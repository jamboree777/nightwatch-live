/**
 * Marker-merge logic for NightWatch Live.
 *
 * A NightWatch note has a machine-owned region delimited by HTML comment
 * markers. The plugin only ever rewrites the content BETWEEN the markers;
 * anything the user writes outside them survives forever. This mirrors the
 * Thusus Vault sync convention (`nw:auto:begin` / `nw:auto:end`).
 *
 * This module has NO Obsidian imports so it can be unit-tested under plain node.
 */

export const NW_BEGIN = "<!-- nw:auto:begin -->";
export const NW_END = "<!-- nw:auto:end -->";

/** Describes how a merge was resolved. Useful for user Notices and tests. */
export type MergeMode =
	| "created" // fresh file, markers created around fetched content
	| "replaced" // both markers found in order, inner region swapped
	| "appended"; // no usable marker pair (missing/corrupt) — appended a fresh block, existing text preserved

export interface MergeResult {
	content: string;
	mode: MergeMode;
}

/** Wrap fetched content in a well-formed auto block. */
export function wrapAuto(fetched: string): string {
	// Normalise trailing whitespace on the fetched payload; keep a single
	// newline inside the block so the markers sit on their own lines.
	const body = fetched.replace(/\s+$/g, "");
	return `${NW_BEGIN}\n${body}\n${NW_END}`;
}

/**
 * Merge freshly fetched auto content into an existing note body.
 *
 * @param existing  Current file contents, or null/undefined if the file does not exist yet.
 * @param fetched   The markdown just fetched from /kg/{BASE}.md (stored verbatim).
 * @returns         The full new file contents plus the mode used.
 *
 * Rules (safety first — never lose user prose):
 *  - No existing file            -> "created": file is just the wrapped block.
 *  - Well-formed marker pair      -> "replaced": swap only the inner region, keep prose outside.
 *  - Missing or corrupt markers   -> "appended": leave all existing text untouched and append a
 *                                    fresh block at the end. We never guess at an in-place edit
 *                                    when the markers are ambiguous, so no data is ever destroyed.
 */
export function mergeAuto(existing: string | null | undefined, fetched: string): MergeResult {
	const block = wrapAuto(fetched);

	if (existing == null || existing.trim() === "") {
		return { content: block + "\n", mode: "created" };
	}

	const beginIdx = existing.indexOf(NW_BEGIN);
	const endIdx = existing.indexOf(NW_END);

	// A usable pair requires both markers present, in order, with begin before end.
	const wellFormed = beginIdx !== -1 && endIdx !== -1 && endIdx > beginIdx;

	if (!wellFormed) {
		// Missing marker, single (corrupt) marker, or reversed order.
		// Preserve every byte of the existing file and append a clean block.
		const trimmedTail = existing.replace(/\s+$/g, "");
		return { content: `${trimmedTail}\n\n${block}\n`, mode: "appended" };
	}

	const before = existing.slice(0, beginIdx);
	const after = existing.slice(endIdx + NW_END.length);
	const merged = `${before}${block}${after}`;
	return { content: merged, mode: "replaced" };
}
