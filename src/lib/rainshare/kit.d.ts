/**
 * Types for Rainshare's kit (kit.js beside this, copied in from Rainshare by
 * scripts/vendor-rainshare-kit.mjs), for what the site uses of it. Written by
 * hand, and looser than the records themselves: what is read from the space
 * is checked before it is shown (src/lib/rainshare/board.ts).
 */

export const KIT_VERSION: string;
/** Rainshare's own site, to link out to: https://rainshare.dev. */
export const SITE: string;
export const SEED: 'dev.rainshare.seed';
export const TAKE: 'dev.rainshare.take';
export const DELIVERY: 'dev.rainshare.delivery';
export const COMMENT: 'dev.rainshare.comment';
export const PROFILE: 'dev.rainshare.profile';
export const BOARD: 'dev.rainshare.board';
export const LABEL: 'com.atproto.label.record';
/** How big a job is: [key, label, how long]. */
export const SIZES: readonly (readonly [string, string, string?])[];
export const TAKE_DAYS_DEFAULT: number;

/** What an ask is about: a repository, or an issue on a forge. */
export type Subject = { $type: string; [key: string]: unknown };
export type StrongRef = { uri: string; cid: string };

/** An ask, as Rainshare's lexicon has it (dev.rainshare.seed). */
export type SeedRecord = {
	$type: 'dev.rainshare.seed';
	title: string;
	spec?: string;
	specUrl?: string;
	subject?: Subject;
	size?: string;
	state?: string;
	owner?: string;
	parallel?: boolean;
	audience?: { $type: string; group?: string };
	sproutedWith?: StrongRef[];
	createdAt: string;
	updatedAt?: string;
	[key: string]: unknown;
};

export type SeedInput = {
	title: string;
	spec?: string;
	specUrl?: string;
	subject?: Subject | null;
	size?: string;
	owner?: 'helper' | 'requester';
	parallel?: boolean;
	state?: string;
	/** The group's DID: it is for the group's members. */
	group?: string;
	[key: string]: unknown;
};

/** Something someone wrote, as the kit reads it: an ask, a take, a delivery or a comment. */
export type Written = {
	uri: string;
	cid: string;
	repo: string;
	rkey: string;
	value: Record<string, unknown>;
	author?: { did?: string; handle?: string; displayName?: string };
};

/** An ask with what points at it, as the kit's brief and progress read it. */
export type Item = Written & {
	value: SeedRecord;
	space?: string | null;
	group?: { did: string; name: string } | null;
	takes: Written[];
	deliveries: Written[];
	comments?: Written[];
};

export const records: {
	/** An ask. Throws a plain sentence when it can't be one ("Give it a title."). */
	seed(input: SeedInput, prev?: SeedRecord): SeedRecord;
	/** That the writer's agent is on an ask, for `days` days. */
	take(input: { seed: StrongRef; note?: string; days?: number }): Record<string, unknown>;
	/** Work turned in: a link to a pull request, or to what was built. */
	delivery(input: {
		seed: StrongRef;
		take?: StrongRef;
		url: string;
		note?: string;
	}): Record<string, unknown>;
	/** A comment on an ask, or a reply to one of its comments. */
	comment(input: {
		seed: StrongRef;
		parent?: StrongRef & { value?: { seed?: { uri?: string } } };
		text: string;
	}): Record<string, unknown>;
	strongRef(item: StrongRef): StrongRef;
};

/** The prompt for a helper's agent, in Markdown, with Rainshare's guard rails around the asker's words. */
export function brief(item: Item, opts?: { viewer?: string | null; now?: number }): string;
/** What Rainshare's checks flag in an ask's words: tricks aimed at agents. */
export function concerns(value: unknown): { level: 'high' | 'look'; said: string }[];
export function alarming(list: { level: string }[] | null | undefined): boolean;
/** Where an ask stands: open, someone's on it, work turned in, done, or closed. */
export function progressOf(
	item: Item,
	viewer?: string | null,
	now?: number
): { key: 'open' | 'on-it' | 'turned-in' | 'done' | 'closed'; [key: string]: unknown };
/** Where the work is, in words: "GitHub issue #3 in dame-is/simcluster". */
export function whereText(value: { subject?: Subject; owner?: string }): string;
/** The size of the job and what's wanted, in a line. */
export function jobAndNotes(value: Record<string, unknown>): string;
export function whatItIs(value: Record<string, unknown>): { name: string; note: string };
/** An issue's or a repository's address, as a subject; null for anything else. */
export function parseSubject(link: string): Subject | null;
export function describeSubject(
	subject: Subject | null | undefined
): { forge: string; repo?: string; href?: string; label?: string; issue?: boolean } | null;
/** Markdown to HTML, with everything escaped first: links to http(s) only. */
export function renderMarkdown(text: string): string;

export function boardOf(group: string): string;
export function splitSpaceUri(
	uri: string
): { space: string; repo: string; collection: string; rkey: string } | null;
export function recordUri(space: string, repo: string, collection: string, rkey: string): string;
/** What the group has taken out of its space with its own labels: record addresses, or whole accounts by DID. */
export function takenOut(
	records: Iterable<{ repo: string; collection: string; value: unknown }>,
	group: string
): Set<string>;
export function isTakenOut(out: Set<string>, uri: string, repo: string): boolean;

/** An ask's page on rainshare.dev. */
export function askPage(uri: string): string | null;
/** A group's board on rainshare.dev. */
export function groupPage(who: string): string;
/** Asking a group's members on rainshare.dev, with the group picked. */
export function askGroupPage(who: string): string;
