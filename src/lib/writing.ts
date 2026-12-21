/**
 * The rules for how this repository's own words are written, as far as a
 * machine can hold them (AGENTS.md, "Docs are part of the change"). Nothing
 * on the site uses this: src/lib/writing.test.ts runs it over the
 * repository's files, so `npm test` fails on a broken rule and says where.
 *
 * Two rules, each where it makes sense:
 *
 * - No em dashes in any file written here: the Markdown, and the comments
 *   and words of the site, the scripts, the consumer's code, the lexicons
 *   and the workflows. A divider in a comment is drawn with box-drawing
 *   lines (── The plinth ──), as most of them already were.
 * - British spelling for the words most often written the American way
 *   (colour, behaviour, favourite, centre, grey), in the prose of the
 *   Markdown only. Code is full of CSS's `color` and `center`, and in the
 *   Markdown too, words in backticks, in fenced code and in addresses are
 *   left as they are.
 *
 * Some files are left out. Tests hold real titles and posts as inputs, and
 * some of those have em dashes in them. The consumer's SQL migrations are a
 * record of what was run in Supabase. What is generated, copied in or
 * gathered (src/lib/lexicons, src/palettes.css, Rainshare's kit, static/)
 * is checked where it is made, or not ours to word.
 *
 * Pure, so it can be tested.
 */

export type Problem = {
	/** Where it is, counted from 1. */
	line: number;
	column: number;
	/** What was found, as it is written. */
	found: string;
	/** What to do about it. */
	fix: string;
};

/** The kinds of file people here write words in. */
const WORDED = /\.(md|ts|js|mjs|cjs|svelte|css|html|json|ya?ml|sh|service|txt)$/;

/** Folders and files the rules leave alone, and why is in the comment above. */
const LEFT_OUT = [
	/(^|\/)node_modules\//,
	/^(build|\.svelte-kit|\.graph-cache|static)\//,
	/^src\/lib\/lexicons\//,
	/^src\/palettes\.css$/,
	/^src\/lib\/rainshare\/kit\.js$/,
	/^consumer\/sql\//,
	/(^|\/)fixtures\//,
	/\.(test|spec)\.[a-z]+$/,
	/^package-lock\.json$/,
	// This file, which has to name what it looks for.
	/^src\/lib\/writing\.ts$/
];

/** Whether a file, by its path from the repository's root, is held to the rules. */
export function checked(path: string): boolean {
	return WORDED.test(path) && !LEFT_OUT.some((out) => out.test(path));
}

/** An em dash, as itself, as an HTML entity, or as an escape in a string. */
const EM_DASH = /\u2014|&mdash;|\\u2014/gi;

/** American spellings and their British ones, with what may follow the stem. */
const AMERICAN = /\b(color|behavior|favorite|center|gray)(s|ed|ing|ful|less|al)?\b/gi;

const BRITISH: Record<string, string> = {
	color: 'colour',
	behavior: 'behaviour',
	favorite: 'favourite',
	center: 'centre',
	gray: 'grey'
};

/** The British spelling of an American word the pattern above found, in the same case. */
export function british(word: string): string {
	const match = /^(color|behavior|favorite|center|gray)(.*)$/i.exec(word);
	if (!match) return word;
	const [, stem, rest] = match;
	const lower = stem.toLowerCase();
	// Centre loses its last e before -ed and -ing: centred, centring.
	const spelt =
		lower === 'center' && /^(ed|ing)$/i.test(rest) ? 'centr' + rest : BRITISH[lower] + rest;
	return stem[0] === stem[0].toUpperCase() ? spelt[0].toUpperCase() + spelt.slice(1) : spelt;
}

/**
 * A line of Markdown with what isn't prose blanked out, so that columns still
 * line up: code in backticks, a link's address, and a bare address.
 */
function prose(line: string): string {
	const blank = (s: string) => ' '.repeat(s.length);
	return line
		.replace(/(`+)[^`]*?\1/g, blank)
		.replace(/\]\([^)]*\)/g, blank)
		.replace(/<https?:[^>]*>/g, blank)
		.replace(/https?:\/\/\S+/g, blank);
}

/** Every place in a file's text where it breaks one of the rules, in order. */
export function problems(path: string, text: string): Problem[] {
	const found: Problem[] = [];
	const markdown = path.endsWith('.md');
	let fenced = false;

	text.split('\n').forEach((line, i) => {
		for (const dash of line.matchAll(EM_DASH)) {
			const divider = /\u2014\u2014/.test(line);
			found.push({
				line: i + 1,
				column: dash.index + 1,
				found: dash[0],
				fix: divider
					? 'an em dash in a divider: draw it with ── instead'
					: 'an em dash: use a comma, a colon, a full stop or brackets instead'
			});
		}

		if (!markdown) return;
		if (/^\s*(```|~~~)/.test(line)) {
			fenced = !fenced;
			return;
		}
		if (fenced) return;
		for (const word of prose(line).matchAll(AMERICAN)) {
			found.push({
				line: i + 1,
				column: word.index + 1,
				found: word[0],
				fix: `American spelling: write "${british(word[0])}"`
			});
		}
	});

	return found;
}
