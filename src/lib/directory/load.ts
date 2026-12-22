import { inkColor, INKS, onInk } from '#lib/data/text.ts';
import type { Directory } from './members.ts';

let pending: Promise<Directory> | undefined;

/**
 * The directory, built once per visit from the graph file the Map room also
 * reads. What builds it is fetched only when it is asked for, since the
 * layout imports this file for its small helpers.
 */
export function loadDirectory(): Promise<Directory> {
	if (!pending) {
		pending = Promise.all([import('#lib/map/sample.ts'), import('./members.ts')]).then(
			([{ loadGraphSample }, { buildDirectory }]) =>
				loadGraphSample('simcluster').then(buildDirectory)
		);
		// A failed read is tried again next time, not kept.
		pending.catch(() => (pending = undefined));
	}
	return pending;
}

/**
 * An account's name in the Directory's addresses (/directory/<slug>), or
 * null when it is not in the list, or the list could not be read.
 */
export function slugOf(did: string): Promise<string | null> {
	return loadDirectory().then(
		(directory) => directory.members.find((m) => m.did === did)?.slug ?? null,
		() => null
	);
}

const inkOf = (directory: Directory, letter: string) =>
	(Math.max(0, directory.communities.indexOf(letter)) % INKS) + 1;

/** A community's colour: the same one the Map room draws it in. */
export const communityColor = (directory: Directory, letter: string) =>
	inkColor(inkOf(directory, letter));

/**
 * The colour of the finest community an account sits in, as the map shades
 * it when it is split all the way: its community's ink, darker or lighter.
 * For a swatch only. Nothing is written on these shades, because the
 * palettes promise contrast on the inks themselves and not on a mix of one.
 */
export const placeColor = (directory: Directory, path: readonly string[]) =>
	directory.groups.get(path.at(-1) ?? '')?.color ?? communityColor(directory, path[0] ?? '');

/** The colour of what is written on a community's colour. */
export const communityOn = (directory: Directory, letter: string) =>
	onInk(inkOf(directory, letter));

const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** A count the way Bluesky's apps print one: 980, 1.2K, 34K. */
export const compactCount = (n: number) => COMPACT.format(n);

/** A number as it is printed on a card: at least three figures, "004". */
export const cardNumber = (n: number) => String(n).padStart(3, '0');

/** The day a moment falls on where the visitor is, in the file's own form (YYYY-MM-DD): null when it is no date. */
export function dayOf(moment: string | null | undefined): string | null {
	const at = moment ? new Date(moment) : null;
	if (!at || Number.isNaN(at.getTime())) return null;
	const two = (n: number) => String(n).padStart(2, '0');
	return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** A day in the file's own form (YYYY-MM-DD) as "19 Dec 2026", for a card's small print. */
export function shortDate(day: string): string {
	const [y, m, d] = day.split('-').map(Number);
	if (!y || !m || !d) return day;
	const month = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
		month: 'short',
		timeZone: 'UTC'
	});
	return `${d} ${month} ${y}`;
}

/** A day in the file's own form (YYYY-MM-DD) as "December 19, 2026". */
export function longDate(day: string): string {
	const [y, m, d] = day.split('-').map(Number);
	if (!y || !m || !d) return day;
	return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
		year: 'numeric',
		month: 'long',
		day: 'numeric',
		timeZone: 'UTC'
	});
}
