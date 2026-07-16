import { App, PluginSettingTab, Setting } from "obsidian";
import type NightWatchLivePlugin from "./main";

export type AutoRefresh = "off" | "30m" | "manual";

export interface NightWatchSettings {
	apiBase: string;
	proKey: string;
	targetFolder: string;
	autoRefresh: AutoRefresh;
}

export const DEFAULT_SETTINGS: NightWatchSettings = {
	apiBase: "https://nightwatch-v1-api.onrender.com",
	proKey: "",
	targetFolder: "NightWatch",
	autoRefresh: "off",
};

export class NightWatchSettingTab extends PluginSettingTab {
	plugin: NightWatchLivePlugin;

	constructor(app: App, plugin: NightWatchLivePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "NightWatch Live" });
		containerEl.createEl("p", {
			text:
				"Read-only market intelligence pulled into your own vault. Informational only — " +
				"NightWatch trading content is PAPER / simulated. Not financial advice.",
			cls: "setting-item-description",
		});

		new Setting(containerEl)
			.setName("API base URL")
			.setDesc("The NightWatch API origin. Leave as default unless you self-host.")
			.addText((t) =>
				t
					.setPlaceholder(DEFAULT_SETTINGS.apiBase)
					.setValue(this.plugin.settings.apiBase)
					.onChange(async (v) => {
						this.plugin.settings.apiBase = v.trim() || DEFAULT_SETTINGS.apiBase;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Pro key")
			.setDesc(
				"Optional. Sent as the X-NW-User-Key header. " +
					"Free tier = delayed / rate-limited data. Pro = fresh (10s) and deeper fields."
			)
			.addText((t) => {
				t.setPlaceholder("(free tier — no key)")
					.setValue(this.plugin.settings.proKey)
					.onChange(async (v) => {
						this.plugin.settings.proKey = v.trim();
						await this.plugin.saveSettings();
					});
				// Render the key like a password field.
				t.inputEl.type = "password";
				t.inputEl.autocapitalize = "off";
				t.inputEl.setAttribute("autocomplete", "off");
			});

		new Setting(containerEl)
			.setName("Target folder")
			.setDesc("Vault folder where NightWatch notes are written.")
			.addText((t) =>
				t
					.setPlaceholder(DEFAULT_SETTINGS.targetFolder)
					.setValue(this.plugin.settings.targetFolder)
					.onChange(async (v) => {
						const cleaned = v.trim().replace(/^\/+|\/+$/g, "");
						this.plugin.settings.targetFolder = cleaned || DEFAULT_SETTINGS.targetFolder;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Auto-refresh")
			.setDesc("How often to re-fetch every note under the target folder.")
			.addDropdown((d) =>
				d
					.addOption("off", "Off")
					.addOption("30m", "Every 30 minutes")
					.addOption("manual", "Manual only")
					.setValue(this.plugin.settings.autoRefresh)
					.onChange(async (v) => {
						this.plugin.settings.autoRefresh = v as AutoRefresh;
						await this.plugin.saveSettings();
						this.plugin.applyAutoRefresh();
					})
			);

		const notes = containerEl.createEl("div", { cls: "setting-item-description" });
		notes.createEl("p", {
			text:
				"Refreshes are rate-polite: sequential with a 2-second gap, and back off automatically " +
				"when the server signals 429. Your own prose (outside the nw:auto markers) is never touched.",
		});
	}
}
