/**
 * URL / header assembly and response classification for NightWatch Live.
 *
 * Kept free of Obsidian imports so it can be unit-tested under plain node with
 * a mock requester. At runtime, main.ts adapts Obsidian's `requestUrl` into the
 * `Requester` shape below (requestUrl avoids browser CORS restrictions).
 */

/** Normalise a base ticker: trim, uppercase. e.g. " btc " -> "BTC". */
export function normalizeBase(input: string): string {
	return input.trim().toUpperCase();
}

/** Build the /kg/{BASE}.md URL from a (possibly trailing-slashed) API base. */
export function buildKgUrl(apiBase: string, rawBase: string): string {
	const cleanBase = apiBase.trim().replace(/\/+$/g, "");
	const ticker = normalizeBase(rawBase);
	return `${cleanBase}/kg/${encodeURIComponent(ticker)}.md`;
}

/**
 * Assemble request headers. The Pro key, when present, is sent as X-NW-User-Key.
 * A blank/whitespace key is treated as absent (free tier).
 */
export function buildHeaders(proKey?: string | null): Record<string, string> {
	const headers: Record<string, string> = {
		Accept: "text/markdown, text/plain, */*",
	};
	if (proKey && proKey.trim() !== "") {
		headers["X-NW-User-Key"] = proKey.trim();
	}
	return headers;
}

/** Minimal HTTP response shape the classifier understands. */
export interface RawResponse {
	status: number;
	text: string;
	headers?: Record<string, string>;
}

/** A pluggable request function — Obsidian's requestUrl in prod, a mock in tests. */
export type Requester = (opts: {
	url: string;
	headers: Record<string, string>;
}) => Promise<RawResponse>;

export type FetchOutcome =
	| { kind: "ok"; body: string }
	| { kind: "rate_limited"; retryAfterMs: number }
	| { kind: "error"; status: number; message: string };

/** Parse a Retry-After header (delta-seconds or HTTP-date) into milliseconds. */
export function parseRetryAfter(value: string | undefined | null, nowMs = Date.now()): number {
	const DEFAULT_MS = 5000;
	if (!value) return DEFAULT_MS;
	const trimmed = value.trim();
	if (/^\d+$/.test(trimmed)) {
		return Math.max(0, parseInt(trimmed, 10) * 1000);
	}
	const dateMs = Date.parse(trimmed);
	if (!Number.isNaN(dateMs)) {
		return Math.max(0, dateMs - nowMs);
	}
	return DEFAULT_MS;
}

/** Case-insensitive header lookup. */
function getHeader(headers: Record<string, string> | undefined, name: string): string | undefined {
	if (!headers) return undefined;
	const lower = name.toLowerCase();
	for (const key of Object.keys(headers)) {
		if (key.toLowerCase() === lower) return headers[key];
	}
	return undefined;
}

/**
 * Fetch a /kg note and classify the outcome. Never throws for HTTP status —
 * network/transport failures are returned as an error outcome with status 0.
 */
export async function fetchKg(
	req: Requester,
	url: string,
	headers: Record<string, string>
): Promise<FetchOutcome> {
	let res: RawResponse;
	try {
		res = await req({ url, headers });
	} catch (e) {
		return { kind: "error", status: 0, message: e instanceof Error ? e.message : String(e) };
	}

	if (res.status === 200) {
		return { kind: "ok", body: res.text };
	}
	if (res.status === 429) {
		return { kind: "rate_limited", retryAfterMs: parseRetryAfter(getHeader(res.headers, "Retry-After")) };
	}
	if (res.status === 404) {
		return { kind: "error", status: 404, message: "No NightWatch note for that ticker (404)." };
	}
	if (res.status === 401 || res.status === 403) {
		return { kind: "error", status: res.status, message: `Access denied (${res.status}). Check your Pro key.` };
	}
	return {
		kind: "error",
		status: res.status,
		message: `NightWatch API returned HTTP ${res.status}.`,
	};
}
