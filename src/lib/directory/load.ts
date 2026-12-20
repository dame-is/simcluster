import { loadGraphSample } from '#lib/map/sample.ts';
import { buildDirectory, type Directory } from './members.ts';

let pending: Promise<Directory> | undefined;

/** The directory, built once per visit from the graph file the Map room also reads. */
export function loadDirectory(): Promise<Directory> {
	if (!pending) {
		pending = loadGraphSample('simcluster').then(buildDirectory);
		// A failed read is tried again next time, not kept.
		pending.catch(() => (pending = undefined));
	}
	return pending;
}

/** A community's colour: the same one the Map room draws it in. */
const COMMUNITY_COLORS = [
	'var(--g-mutual)',
	'var(--g-following)',
	'var(--g-follower)',
	'var(--g-second)'
];
export const communityColor = (directory: Directory, letter: string) =>
	COMMUNITY_COLORS[Math.max(0, directory.communities.indexOf(letter)) % COMMUNITY_COLORS.length];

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
