import { test } from "node:test";
import assert from "node:assert/strict";
import {
	buildKgUrl,
	buildHeaders,
	normalizeBase,
	parseRetryAfter,
	fetchKg,
	type Requester,
	type RawResponse,
} from "../src/api.ts";

test("normalizeBase trims and uppercases", () => {
	assert.equal(normalizeBase("  btc "), "BTC");
	assert.equal(normalizeBase("Eth"), "ETH");
});

test("buildKgUrl strips trailing slashes and uppercases ticker", () => {
	assert.equal(
		buildKgUrl("https://nightwatch-v1-api.onrender.com/", "btc"),
		"https://nightwatch-v1-api.onrender.com/kg/BTC.md"
	);
	assert.equal(
		buildKgUrl("https://nightwatch-v1-api.onrender.com///", " eth "),
		"https://nightwatch-v1-api.onrender.com/kg/ETH.md"
	);
});

test("buildHeaders: no key -> free tier (no X-NW-User-Key)", () => {
	const h = buildHeaders("");
	assert.equal(h["X-NW-User-Key"], undefined);
	assert.ok(h["Accept"].includes("markdown"));
	const h2 = buildHeaders(undefined);
	assert.equal(h2["X-NW-User-Key"], undefined);
	const h3 = buildHeaders("   ");
	assert.equal(h3["X-NW-User-Key"], undefined);
});

test("buildHeaders: key present -> X-NW-User-Key set and trimmed", () => {
	const h = buildHeaders("  secret-key  ");
	assert.equal(h["X-NW-User-Key"], "secret-key");
});

test("parseRetryAfter: seconds, http-date, missing", () => {
	assert.equal(parseRetryAfter("12"), 12000);
	assert.equal(parseRetryAfter(null), 5000);
	assert.equal(parseRetryAfter(undefined), 5000);
	assert.equal(parseRetryAfter("garbage"), 5000);
	const now = Date.parse("2026-07-16T00:00:00Z");
	const future = "Thu, 16 Jul 2026 00:00:10 GMT";
	assert.equal(parseRetryAfter(future, now), 10000);
});

function mockRequester(res: Partial<RawResponse> & { throwErr?: Error }): Requester {
	return async () => {
		if (res.throwErr) throw res.throwErr;
		return { status: res.status ?? 200, text: res.text ?? "", headers: res.headers };
	};
}

test("fetchKg 200 -> ok with body", async () => {
	const req = mockRequester({ status: 200, text: "# BTC note" });
	const out = await fetchKg(req, "http://x/kg/BTC.md", {});
	assert.equal(out.kind, "ok");
	if (out.kind === "ok") assert.equal(out.body, "# BTC note");
});

test("fetchKg 429 -> rate_limited with Retry-After honored (case-insensitive)", async () => {
	const req = mockRequester({ status: 429, headers: { "retry-after": "7" } });
	const out = await fetchKg(req, "http://x/kg/BTC.md", {});
	assert.equal(out.kind, "rate_limited");
	if (out.kind === "rate_limited") assert.equal(out.retryAfterMs, 7000);
});

test("fetchKg 429 with no header -> default backoff", async () => {
	const req = mockRequester({ status: 429 });
	const out = await fetchKg(req, "http://x/kg/BTC.md", {});
	assert.equal(out.kind, "rate_limited");
	if (out.kind === "rate_limited") assert.equal(out.retryAfterMs, 5000);
});

test("fetchKg 500 -> error with status", async () => {
	const req = mockRequester({ status: 500 });
	const out = await fetchKg(req, "http://x/kg/BTC.md", {});
	assert.equal(out.kind, "error");
	if (out.kind === "error") assert.equal(out.status, 500);
});

test("fetchKg 404 -> friendly error", async () => {
	const req = mockRequester({ status: 404 });
	const out = await fetchKg(req, "http://x/kg/ZZZ.md", {});
	assert.equal(out.kind, "error");
	if (out.kind === "error") assert.match(out.message, /404/);
});

test("fetchKg 403 -> mentions Pro key", async () => {
	const req = mockRequester({ status: 403 });
	const out = await fetchKg(req, "http://x/kg/BTC.md", {});
	assert.equal(out.kind, "error");
	if (out.kind === "error") assert.match(out.message, /Pro key/);
});

test("fetchKg network throw -> error status 0", async () => {
	const req = mockRequester({ throwErr: new Error("ECONNRESET") });
	const out = await fetchKg(req, "http://x/kg/BTC.md", {});
	assert.equal(out.kind, "error");
	if (out.kind === "error") {
		assert.equal(out.status, 0);
		assert.match(out.message, /ECONNRESET/);
	}
});

test("fetchKg passes headers through to the requester", async () => {
	let seen: Record<string, string> = {};
	const req: Requester = async ({ headers }) => {
		seen = headers;
		return { status: 200, text: "ok" };
	};
	await fetchKg(req, "http://x/kg/BTC.md", buildHeaders("k"));
	assert.equal(seen["X-NW-User-Key"], "k");
});
