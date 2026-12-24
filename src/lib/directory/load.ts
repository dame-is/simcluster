import { inkColor, INKS, onInk } from '#lib/data/text.ts';
import type { GraphSample } from '#lib/map/networkGraph.ts';
import type { Ground } from './ground.ts';
import { away, type Start } from './groundwork.ts';
import type { Directory } from './members.ts';

type Read = { sample: GraphSample; directory: Directory };

let read: Promise<Read> | undefined;
let pending: Promise<Directory> | undefined;
let ground: Promise<Ground | null> | undefined;

/**
 * The graph file the Map room also reads and the directory built from it,
 * read once per visit. What reads and builds them is fetched only when it is
 * asked for, since the layout imports this file for its small helpers.
 */
function readBoth(): Promise<Read> {
	if (!read) {
		read = Promise.all([import('#lib/map/sample.ts'), import('./members.ts')]).then(
			([{ loadGraphSample }, { buildDirectory }]) =>
				loadGraphSample('simcluster').then((sample) => ({
					sample,
					directory: buildDirectory(sample)
				}))
		);
		// A failed read is tried again next time, not kept.
		read.catch(() => (read = undefined));
	}
	return read;
}

/** The directory, built once per visit from the graph file the Map room also reads. */
export function loadDirectory(): Promise<Directory> {
	if (!pending) {
		pending = readBoth().then(({ directory }) => directory);
		pending.catch(() => (pending = undefined));
	}
	return pending;
}

/** The browser's own worker, running ground.worker.ts. */
const worker: Start = (heard, failed) => {
	if (typeof Worker === 'undefined') return null;
	const made = new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module' });
	made.onmessage = (event: MessageEvent<Ground | null>) => heard(event.data);
	made.onerror = failed;
	made.onmessageerror = failed;
	return { send: (job) => made.postMessage(job), stop: () => made.terminate() };
};

/**
 * The map's ground for a small map (ground.ts), worked out once per visit:
 * null for a graph with no view of every account. A worker works it out
 * where there is one (groundwork.ts has why and how), and the page itself
 * where there is not, after it has painted. A failed read is tried again
 * next time, not kept.
 *
 * A page that will show a small map asks as it opens, before the list has
 * been read: the worker then has its job the moment the graph arrives and
 * works while the list is drawn.
 */
export function loadGround(): Promise<Ground | null> {
	if (!ground) {
		const both = readBoth();
		ground = away(worker, both, ({ sample, directory }) => ({
			sample,
			levels: directory.levels
		})).catch(async () => {
			const [{ buildGround }, { sample, directory }] = await Promise.all([
				import('./ground.ts'),
				both
			]);
			// It takes a tenth of a second or more here, so the page paints first.
			await new Promise((painted) => setTimeout(painted, 0));
			return buildGround(sample, directory);
		});
		ground.catch(() => (ground = undefined));
	}
	return ground;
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
