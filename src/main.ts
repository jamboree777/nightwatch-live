import {
	App,
	Modal,
	Notice,
	Plugin,
	Setting,
	TFile,
	normalizePath,
	requestUrl,
} from "obsidian";
import {
	DEFAULT_SETTINGS,
	NightWatchSettingTab,
	type NightWatchSettings,
} from "./settings";
import {
	buildHeaders,
	buildKgUrl,
	fetchKg,
	normalizeBase,
	type RawResponse,
	type Requester,
} from "./api";
import { mergeAuto } from "./merge";

const REFRESH_SPACING_MS = 2000;
const MAX_BACKOFF_MS = 60_000;

export default class NightWatchLivePlugin extends Plugin {
	settings: NightWatchSettings = DEFAULT_SETTINGS;
	private refreshIntervalId: number | null = null;

	/** Adapter: Obsidian's requestUrl -> the pure Requester shape used by api.ts. */
	private requester: Requester = async ({ url, headers }): Promise<RawResponse> => {
		const res = await requestUrl({ url, headers, method: "GET", throw: false });
		return { status: res.status, text: res.text, headers: res.headers };
	};

	async onload(): Promise<void> {
		await this.loadSettings();

		this.addCommand({
			id: "fetch-token-note",
			name: "Fetch token note",
			callback: () => this.commandFetchToken(),
		});

		this.addCommand({
			id: "refresh-all",
			name: "Refresh all",
			callback: () => this.refreshAll(),
		});

		this.addSettingTab(new NightWatchSettingTab(this.app, this));
		this.applyAutoRefresh();
	}

	onunload(): void {
		this.clearAutoRefresh();
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	// ---- auto-refresh timer -------------------------------------------------

	applyAutoRefresh(): void {
		this.clearAutoRefresh();
		if (this.settings.autoRefresh === "30m") {
			const id = window.setInterval(() => void this.refreshAll(true), 30 * 60 * 1000);
			this.registerInterval(id);
			this.refreshIntervalId = id;
		}
	}

	private clearAutoRefresh(): void {
		if (this.refreshIntervalId !== null) {
			window.clearInterval(this.refreshIntervalId);
			this.refreshIntervalId = null;
		}
	}

	// ---- commands -----------------------------------------------------------

	private async commandFetchToken(): Promise<void> {
		const selection = this.app.workspace.activeEditor?.editor?.getSelection()?.trim();
		if (selection && /^[A-Za-z0-9._-]{1,15}$/.test(selection)) {
			await this.fetchOne(selection);
			return;
		}
		new TickerModal(this.app, (ticker) => void this.fetchOne(ticker)).open();
	}

	/** Fetch a single ticker and write/merge it into the vault. */
	async fetchOne(rawTicker: string): Promise<void> {
		const base = normalizeBase(rawTicker);
		if (!base) {
			new Notice("NightWatch: no ticker given.");
			return;
		}
		const url = buildKgUrl(this.settings.apiBase, base);
		const headers = buildHeaders(this.settings.proKey);
		const notice = new Notice(`NightWatch: fetching ${base}…`, 0);
		try {
			const outcome = await fetchKg(this.requester, url, headers);
			if (outcome.kind === "rate_limited") {
				notice.hide();
				new Notice(
					`NightWatch: rate-limited (429). Try again in ~${Math.ceil(
						outcome.retryAfterMs / 1000
					)}s, or add a Pro key in settings.`
				);
				return;
			}
			if (outcome.kind === "error") {
				notice.hide();
				new Notice(`NightWatch: ${outcome.message}`);
				return;
			}
			const mode = await this.writeNote(base, outcome.body);
			notice.hide();
			new Notice(`NightWatch: ${base} ${mode}.`);
		} catch (e) {
			notice.hide();
			new Notice(`NightWatch: unexpected error fetching ${base}.`);
			console.error("NightWatch Live fetchOne error", e);
		}
	}

	/**
	 * Write or merge fetched content into NightWatch/{BASE}.md.
	 * Returns the merge mode for the user Notice.
	 */
	private async writeNote(base: string, body: string): Promise<string> {
		const folder = this.settings.targetFolder.replace(/^\/+|\/+$/g, "");
		await this.ensureFolder(folder);
		const path = normalizePath(`${folder}/${base}.md`);
		const existingFile = this.app.vault.getAbstractFileByPath(path);

		if (existingFile instanceof TFile) {
			const current = await this.app.vault.read(existingFile);
			const { content, mode } = mergeAuto(current, body);
			await this.app.vault.modify(existingFile, content);
			return mode;
		}
		const { content, mode } = mergeAuto(null, body);
		await this.app.vault.create(path, content);
		return mode;
	}

	private async ensureFolder(folder: string): Promise<void> {
		if (!folder) return;
		const existing = this.app.vault.getAbstractFileByPath(normalizePath(folder));
		if (existing) return;
		try {
			await this.app.vault.createFolder(normalizePath(folder));
		} catch (e) {
			// Race: another write may have created it. Ignore "already exists".
			if (!this.app.vault.getAbstractFileByPath(normalizePath(folder))) {
				throw e;
			}
		}
	}

	// ---- refresh all --------------------------------------------------------

	async refreshAll(silentStart = false): Promise<void> {
		const folder = this.settings.targetFolder.replace(/^\/+|\/+$/g, "");
		const prefix = folder ? `${folder}/` : "";
		const files = this.app.vault
			.getMarkdownFiles()
			.filter((f) => (prefix ? f.path.startsWith(prefix) : true));

		if (files.length === 0) {
			if (!silentStart) new Notice("NightWatch: no notes to refresh yet.");
			return;
		}

		if (!silentStart) new Notice(`NightWatch: refreshing ${files.length} note(s)…`);

		let ok = 0;
		let failed = 0;
		let backoff = 0;

		for (const file of files) {
			const base = file.basename.toUpperCase();
			const url = buildKgUrl(this.settings.apiBase, base);
			const headers = buildHeaders(this.settings.proKey);

			const outcome = await fetchKg(this.requester, url, headers);

			if (outcome.kind === "rate_limited") {
				backoff = Math.min(
					MAX_BACKOFF_MS,
					Math.max(outcome.retryAfterMs, backoff ? backoff * 2 : REFRESH_SPACING_MS * 2)
				);
				new Notice(
					`NightWatch: rate-limited on ${base}. Backing off ~${Math.ceil(
						backoff / 1000
					)}s…`
				);
				await sleep(backoff);
				// Retry this same file once after the backoff.
				const retry = await fetchKg(this.requester, url, headers);
				if (retry.kind === "ok") {
					await this.writeNote(base, retry.body);
					ok++;
				} else {
					failed++;
				}
			} else if (outcome.kind === "error") {
				failed++;
			} else {
				await this.writeNote(base, outcome.body);
				ok++;
				backoff = 0;
			}

			await sleep(REFRESH_SPACING_MS);
		}

		new Notice(`NightWatch: refresh done — ${ok} updated, ${failed} failed.`);
	}
}

/** Small blocking sleep used to space out polite sequential fetches. */
function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Prompt the user for a ticker when there is no usable selection. */
class TickerModal extends Modal {
	private value = "";
	private readonly onSubmit: (ticker: string) => void;

	constructor(app: App, onSubmit: (ticker: string) => void) {
		super(app);
		this.onSubmit = onSubmit;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.createEl("h3", { text: "NightWatch: fetch token note" });

		new Setting(contentEl).setName("Ticker").addText((t) => {
			t.setPlaceholder("BTC").onChange((v) => (this.value = v));
			t.inputEl.focus();
			t.inputEl.addEventListener("keydown", (evt) => {
				if (evt.key === "Enter") {
					evt.preventDefault();
					this.submit();
				}
			});
		});

		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText("Fetch")
				.setCta()
				.onClick(() => this.submit())
		);
	}

	private submit(): void {
		const ticker = this.value.trim();
		this.close();
		if (ticker) this.onSubmit(ticker);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
