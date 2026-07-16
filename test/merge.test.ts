import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeAuto, wrapAuto, NW_BEGIN, NW_END } from "../src/merge.ts";

const FETCHED = "token: BTC\n\n# BTC · NW Grade A\nfresh body";

test("fresh file: creates markers around fetched content", () => {
	const { content, mode } = mergeAuto(null, FETCHED);
	assert.equal(mode, "created");
	assert.ok(content.includes(NW_BEGIN));
	assert.ok(content.includes(NW_END));
	assert.ok(content.includes("# BTC · NW Grade A"));
	// begin comes before end
	assert.ok(content.indexOf(NW_BEGIN) < content.indexOf(NW_END));
});

test("empty-string existing is treated as fresh", () => {
	const { mode } = mergeAuto("   \n  ", FETCHED);
	assert.equal(mode, "created");
});

test("existing with prose above and below: replaces only inner region, preserves prose", () => {
	const existing =
		"# My own title\n\nMy note above.\n\n" +
		wrapAuto("OLD auto content that must vanish") +
		"\n\n## My footnotes\nKeep me too.\n";

	const { content, mode } = mergeAuto(existing, "NEW auto content");
	assert.equal(mode, "replaced");
	assert.ok(content.includes("My note above."), "prose above preserved");
	assert.ok(content.includes("## My footnotes"), "prose below preserved");
	assert.ok(content.includes("Keep me too."), "trailing prose preserved");
	assert.ok(content.includes("NEW auto content"), "new content present");
	assert.ok(!content.includes("OLD auto content"), "old auto content removed");
	// exactly one marker pair remains
	assert.equal(content.split(NW_BEGIN).length - 1, 1);
	assert.equal(content.split(NW_END).length - 1, 1);
});

test("corrupted single marker (only begin): appends fresh block, loses nothing", () => {
	const existing = `# User note\n${NW_BEGIN}\nhalf-written, no end marker\nmore user prose`;
	const { content, mode } = mergeAuto(existing, "RECOVERED content");
	assert.equal(mode, "appended");
	assert.ok(content.includes("# User note"), "user prose preserved");
	assert.ok(content.includes("half-written, no end marker"), "damaged region preserved, not destroyed");
	assert.ok(content.includes("RECOVERED content"), "fresh content appended");
	// A well-formed pair now exists at the tail
	const b = content.lastIndexOf(NW_BEGIN);
	const e = content.lastIndexOf(NW_END);
	assert.ok(e > b, "appended block is well-formed");
});

test("corrupted single marker (only end): appends fresh block", () => {
	const existing = `# User note\nsome prose\n${NW_END}\ntrailing`;
	const { content, mode } = mergeAuto(existing, "RECOVERED");
	assert.equal(mode, "appended");
	assert.ok(content.includes("# User note"));
	assert.ok(content.includes("RECOVERED"));
});

test("reversed markers (end before begin): treated as corrupt, appends", () => {
	const existing = `${NW_END}\nweird\n${NW_BEGIN}`;
	const { mode } = mergeAuto(existing, "X");
	assert.equal(mode, "appended");
});

test("no markers at all (user-made file): appends, preserves everything", () => {
	const existing = "# Pre-existing user file\n\nLots of my own research here.\n";
	const { content, mode } = mergeAuto(existing, "AUTO");
	assert.equal(mode, "appended");
	assert.ok(content.includes("Lots of my own research here."));
	assert.ok(content.includes("AUTO"));
	assert.ok(content.includes(NW_BEGIN) && content.includes(NW_END));
});

test("idempotent replace: refreshing a replaced file keeps a single pair", () => {
	const first = mergeAuto(null, "v1").content;
	const second = mergeAuto(first, "v2").content;
	assert.equal(second.split(NW_BEGIN).length - 1, 1);
	assert.equal(second.split(NW_END).length - 1, 1);
	assert.ok(second.includes("v2"));
	assert.ok(!second.includes("v1"));
});
