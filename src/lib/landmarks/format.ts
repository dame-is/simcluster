/** Small helpers for writing the Landmarks' numbers and dates, in the site's en-US forms. */

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/** "Dec 19, 2026" from an ISO time or milliseconds. */
export const shortDate = (at: string | number) =>
	new Date(at).toLocaleDateString('en-US', {
		month: 'short',
		day: 'numeric',
		year: 'numeric',
		timeZone: 'UTC'
	});

/** "Dec 19" from an ISO time or milliseconds. */
export const dayMonth = (at: string | number) =>
	new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "December 2026" from YYYY-MM. */
export const monthName = (ym: string) =>
	new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-US', {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});

/** "Mar" from YYYY-MM. */
export const monthShort = (ym: string) =>
	new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	const suffix = teen
		? 'th'
		: (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th');
	return `${n}${suffix}`;
}

/** Bluesky's web address for an account. */
export const profileLink = (did: string) => `https://bsky.app/profile/${did}`;

/** Bluesky's web address for a record: a post, a feed or a list. Null for anything else. */
export function recordLink(uri: string): string | null {
	const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(uri);
	if (!m) return null;
	const [, did, collection, rkey] = m;
	const kind = {
		'app.bsky.feed.post': 'post',
		'app.bsky.feed.generator': 'feed',
		'app.bsky.graph.list': 'lists',
		'app.bsky.graph.starterpack': 'starter-pack'
	}[collection];
	if (!kind) return null;
	return kind === 'starter-pack'
		? `https://bsky.app/starter-pack/${did}/${rkey}`
		: `https://bsky.app/profile/${did}/${kind}/${rkey}`;
}
