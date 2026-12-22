/**
 * Where the Tangled room is, from its address, and the address of each thing
 * in it.
 *
 * The front (/tangled) has the repository at a glance: its files, the latest
 * changes, the open issues and the ways to help. Everything else is a level
 * down from it (src/lib/place.ts), in the address so it can be linked to:
 *
 *   ?tree=src/lib          a folder
 *   ?blob=src/lib/rooms.ts a file (#L12 for one of its lines)
 *   ?commits               every change, newest first
 *   ?issues                every issue (&state=closed for those closed)
 *   ?issue=<key>           one issue, by its record key on Tangled
 *   ?new=problem|idea      the form for a new one (&about=<file> or &from=<page>
 *                          to say what it is about)
 *
 * Pure, so it can be tested without a browser.
 */

export type Kind = 'problem' | 'idea';

export type Where =
	| { view: 'front' }
	| { view: 'tree'; path: string }
	| { view: 'blob'; path: string }
	| { view: 'commits' }
	| { view: 'issues'; state: 'open' | 'closed' }
	| { view: 'issue'; key: string }
	| { view: 'new'; kind: Kind; about: string | null; from: string | null };

/** A path in the repository as the address may give it: no leading, trailing or doubled slashes, and no way out of it. */
export function cleanPath(raw: string | null): string {
	return (raw ?? '')
		.split('/')
		.filter((part) => part && part !== '.' && part !== '..')
		.join('/');
}

/** A record key, as Tangled mints them: letters, figures and a few marks. */
const KEY = /^[A-Za-z0-9._:~-]{1,512}$/;

/** A page on this site, for `from`: a path from the root, nothing else. */
const cleanFrom = (raw: string | null) =>
	raw && /^\/[A-Za-z0-9/_.-]{0,200}$/.test(raw) && !raw.startsWith('//') ? raw : null;

export function whereOf(search: Pick<URLSearchParams, 'get' | 'has'>): Where {
	if (search.has('new')) {
		return {
			view: 'new',
			kind: search.get('new') === 'idea' ? 'idea' : 'problem',
			about: cleanPath(search.get('about')) || null,
			from: cleanFrom(search.get('from'))
		};
	}
	const key = search.get('issue');
	if (key && KEY.test(key)) return { view: 'issue', key };
	if (search.has('issues')) {
		return { view: 'issues', state: search.get('state') === 'closed' ? 'closed' : 'open' };
	}
	if (search.has('commits')) return { view: 'commits' };
	const blob = cleanPath(search.get('blob'));
	if (blob) return { view: 'blob', path: blob };
	const tree = cleanPath(search.get('tree'));
	if (tree) return { view: 'tree', path: tree };
	return { view: 'front' };
}

/** The line of a file that an address's fragment names (`#L12`), counted from 1, or null. */
export function lineOf(hash: string): number | null {
	const m = /^#L([1-9]\d{0,6})$/.exec(hash);
	return m ? Number(m[1]) : null;
}

/**
 * The address of a place in the Tangled room. Slashes in a path are left as
 * they are, so the address reads as the path does.
 */
export function hrefOf(where: Where): string {
	const q = (pairs: [string, string][]) =>
		'/tangled?' +
		pairs
			.map(([k, v]) =>
				v === '' ? k : `${k}=${encodeURIComponent(v).replace(/%2F/g, '/').replace(/%3A/g, ':')}`
			)
			.join('&');
	switch (where.view) {
		case 'front':
			return '/tangled';
		case 'tree':
			return where.path ? q([['tree', where.path]]) : '/tangled';
		case 'blob':
			return q([['blob', where.path]]);
		case 'commits':
			return q([['commits', '']]);
		case 'issues':
			return where.state === 'closed'
				? q([
						['issues', ''],
						['state', 'closed']
					])
				: q([['issues', '']]);
		case 'issue':
			return q([['issue', where.key]]);
		case 'new': {
			const pairs: [string, string][] = [['new', where.kind]];
			if (where.about) pairs.push(['about', where.about]);
			if (where.from) pairs.push(['from', where.from]);
			return q(pairs);
		}
	}
}

/**
 * Which of a phone's two tabs a place is under (./Tabs.svelte): the code,
 * which is the front, a folder or a file, or the changes to it. Null for the
 * issues and the form for a new one, which are under neither.
 */
export function tabOf(where: Where): 'code' | 'changes' | null {
	switch (where.view) {
		case 'front':
		case 'tree':
		case 'blob':
			return 'code';
		case 'commits':
			return 'changes';
		default:
			return null;
	}
}

/** What the page is called at the head of the room, for each place. */
export function titleOf(where: Where): string {
	switch (where.view) {
		case 'front':
			return 'Tangled';
		case 'tree':
		case 'blob':
			return where.path.split('/').at(-1) ?? 'Tangled';
		case 'commits':
			return 'Every change';
		case 'issues':
			return where.state === 'closed' ? 'Closed issues' : 'Open issues';
		case 'issue':
			return 'An issue';
		case 'new':
			return where.kind === 'idea' ? 'Suggest something' : 'Report a problem';
	}
}
