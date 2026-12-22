/**
 * Which announcements someone signed in has dismissed: a list of the
 * records' addresses, newest first. Dismissed, one leaves the notifications
 * but not the list of announcements (`shows` in ./notes.ts). The list only
 * grows, so two of them, from two devices, are put together and neither
 * brings back what the other dismissed. ./dismissed.svelte.ts keeps it in
 * the browser, and src/lib/settings in the person's account.
 *
 * Pure, so it can be tested without a browser.
 */

import { ANNOUNCEMENT } from '#lib/atproto/config.ts';

/**
 * How many are remembered, as the lexicon says. The site reads the latest 20
 * of each announcer (PER_ANNOUNCER in ./announcements.ts), so those let go,
 * the oldest, are long out of the list.
 */
export const MOST_DISMISSED = 100;

const ADDRESS = new RegExp(
	`^at://did:[a-z]+:[a-zA-Z0-9._:%-]{1,256}/${ANNOUNCEMENT.replaceAll('.', '\\.')}/([a-zA-Z0-9._~:-]{1,512})$`
);
const isAddress = (v: unknown): v is string => typeof v === 'string' && ADDRESS.test(v);

/** A record's key, which begins with when it was written, so a later one sorts after. */
const keyOf = (uri: string) => ADDRESS.exec(uri)?.[1] ?? '';

/** Each address once, the newest first, and no more than are remembered. */
function tidy(uris: readonly string[]): string[] {
	const newestFirst = (a: string, b: string) => {
		const [x, y] = [keyOf(a), keyOf(b)];
		return x === y ? (a < b ? -1 : 1) : x > y ? -1 : 1;
	};
	return [...new Set(uris)].sort(newestFirst).slice(0, MOST_DISMISSED);
}

/**
 * What a record holds, checked: undefined when it is not a list. It is the
 * person's own, but another app with access to their settings could have
 * written it, so anything in it that is not an announcement's address is
 * left out.
 */
export function dismissedOf(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return tidy(value.slice(0, MOST_DISMISSED * 2).filter(isAddress));
}

/** What a browser holds for an account, checked. */
export function readDismissed(raw: string | null): string[] {
	if (!raw) return [];
	try {
		return dismissedOf(JSON.parse(raw)) ?? [];
	} catch {
		return [];
	}
}

/** Two lists put together, from wherever each came: what either has dismissed. */
export function joinDismissed(
	a: string[] | undefined,
	b: string[] | undefined
): string[] | undefined {
	if (!a) return b;
	if (!b) return a;
	return tidy([...a, ...b]);
}

/** Whether `mine` has any that `theirs` does not: then whoever holds `theirs` has to catch up. */
export function dismissedAhead(mine: readonly string[], theirs: readonly string[] = []): boolean {
	const both = tidy([...theirs, ...mine]);
	return both.some((uri) => !theirs.includes(uri));
}
