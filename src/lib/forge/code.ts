/**
 * The repository's files and changes, made ready to show: folders before
 * files, where a path leads, how big a file is, whether it can be shown as
 * text, and a change's message split into its first line and the rest.
 * Also where the same thing is on Tangled and on GitHub.
 *
 * Pure, so it can be tested without a browser.
 */

import type { Entry } from './tangled.ts';

const FOLDER = '0040000';
const LINK = '0120000';
const SUBMODULE = '0160000';

export const isFolder = (entry: Pick<Entry, 'mode'>) => entry.mode === FOLDER;
export const isLink = (entry: Pick<Entry, 'mode'>) => entry.mode === LINK;
export const isSubmodule = (entry: Pick<Entry, 'mode'>) => entry.mode === SUBMODULE;

/** Folders first, then files, each in order of name as a person would sort them. */
export function sortEntries<T extends Pick<Entry, 'mode' | 'name'>>(entries: readonly T[]): T[] {
	return [...entries].sort(
		(a, b) =>
			Number(isFolder(b)) - Number(isFolder(a)) ||
			a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true })
	);
}

/** A path inside a folder. */
export const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** The folder a path is in: '' for the top. */
export const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');

/** Each folder on the way to a path, from the top, with where it leads. */
export function crumbs(path: string): { name: string; path: string }[] {
	const parts = path.split('/').filter(Boolean);
	return parts.map((name, i) => ({ name, path: parts.slice(0, i + 1).join('/') }));
}

/** A size in bytes, in a few characters: "334 bytes", "1.1 KB", "52 KB", "3.4 MB". */
export function sizeName(bytes: number): string {
	if (bytes < 1000) return bytes === 1 ? '1 byte' : `${bytes} bytes`;
	const kb = bytes / 1000;
	if (kb < 1000) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
	const mb = kb / 1000;
	return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** Pictures the browser can draw from the knot's bytes. SVG is shown as its text, which is its source. */
const PICTURES = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp']);

export const extensionOf = (name: string) => {
	const dot = name.lastIndexOf('.');
	return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

export const isPicture = (name: string) => PICTURES.has(extensionOf(name));

/** Files bigger than this are not drawn line by line here: they open on Tangled. */
export const MAX_SHOWN = 400_000;

/**
 * A file's bytes as text, or null when they aren't text: a zero byte in
 * the first few thousand, or bytes that aren't UTF-8.
 */
export function decodeText(bytes: Uint8Array): string | null {
	const head = bytes.subarray(0, 8000);
	if (head.includes(0)) return null;
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return null;
	}
}

/** A file's text as lines, without the empty one a final newline would leave. */
export function linesOf(text: string): string[] {
	const lines = text.split(/\r\n|\n|\r/);
	if (lines.length > 1 && lines.at(-1) === '') lines.pop();
	return lines;
}

/** Git's short name for a change: the first seven characters of its hash. */
export const shortHash = (hash: string) => hash.slice(0, 7);

/**
 * A change's message: its first line, and the rest with git's trailers
 * (Co-Authored-By:, Signed-off-by: and the like, a block of "Key: value"
 * lines at the very end) taken off, since they say who helped rather than
 * what changed. The trailers are given back on their own.
 */
export function messageOf(message: string): { title: string; body: string; trailers: string[] } {
	const lines = message.replace(/\r\n/g, '\n').trimEnd().split('\n');
	const title = (lines.shift() ?? '').trim();
	const rest = lines;
	let cut = rest.length;
	while (cut > 0 && /^[A-Za-z][A-Za-z0-9-]*: \S/.test(rest[cut - 1])) cut--;
	// Trailers stand in a block of their own, after an empty line (or straight after the title).
	const trailers =
		cut < rest.length && (cut === 0 || rest[cut - 1].trim() === '') ? rest.slice(cut) : [];
	const body = (trailers.length ? rest.slice(0, cut) : rest).join('\n').trim();
	return { title, body, trailers };
}

/**
 * Where the same thing is on Tangled, from the repository's page there
 * (TANGLED_URL in src/lib/site.ts). Each part of a path is escaped on its
 * own, so the slashes stay slashes.
 */
const segments = (path: string) => path.split('/').map(encodeURIComponent).join('/');

export const tangledPages = (page: string, ref: string) => ({
	repo: page,
	tree: (path: string) =>
		path ? `${page}/tree/${encodeURIComponent(ref)}/${segments(path)}` : page,
	blob: (path: string) => `${page}/blob/${encodeURIComponent(ref)}/${segments(path)}`,
	commit: (hash: string) => `${page}/commit/${hash}`,
	commits: `${page}/commits/${encodeURIComponent(ref)}`,
	issues: `${page}/issues`,
	issue: (key: string) => `${page}/issues/${encodeURIComponent(key)}`,
	newIssue: `${page}/issues/new`,
	pulls: `${page}/pulls`
});

/** The same on GitHub, from the repository's page there (REPO_URL in src/lib/site.ts). */
export const githubPages = (page: string, ref: string) => ({
	repo: page,
	tree: (path: string) =>
		path ? `${page}/tree/${encodeURIComponent(ref)}/${segments(path)}` : page,
	blob: (path: string) => `${page}/blob/${encodeURIComponent(ref)}/${segments(path)}`,
	commit: (hash: string) => `${page}/commit/${hash}`,
	issues: `${page}/issues`,
	newIssue: `${page}/issues/new`,
	pulls: `${page}/pulls`,
	fork: `${page}/fork`
});

/** The command that copies the repository, from its page on Tangled. */
export const cloneCommand = (page: string) => `git clone ${page}`;
