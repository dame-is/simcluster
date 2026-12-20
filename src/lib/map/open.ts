/*
 * Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
 * src/components/explore/network/open.ts). Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.
 */

/**
 * Where the map's state is kept, and opening and closing its full screen.
 *
 * What is being looked at (the view, the layer, how finely its communities
 * are split, the account picked, the account it is compared with, the day
 * on the day layer, the moment on the replay, and the kind of interaction
 * on the day, live and replay layers)
 * is in the query string, so a link reopens it, and a change replaces the
 * address rather than adding an entry: Back leaves the room in one step
 * however much was explored.
 *
 * The map opens on the live layer: an address that names no layer means it,
 * and choosing it again takes `layer` out of the address. The links of the
 * file (mutuals, for the simcluster sample) are `layer=links`.
 *
 * The map is full screen while the address ends in `#graph`, so Back closes
 * it.
 *
 * Every change goes through SvelteKit's `goto`, so `page.url` follows and
 * the room reads its state from there.
 */

import { goto } from '$app/navigation';

const HASH = '#graph';

/** The layer the map opens on, and the one an address without `layer` means. */
export const DEFAULT_LAYER = 'live';
/** The file's links (mutuals, for the simcluster sample), which the map opened on before live did. */
export const LINKS_LAYER = 'links';

let pushed = false;
let opener: HTMLElement | null = null;
/** The query a change still on its way is writing, so a second change made before it lands builds on it. */
let intended: string | null = null;

/**
 * `layer` is never '': it is DEFAULT_LAYER where the address names none.
 * `split` is how many times the communities are split again: '' (the
 * file's own), '1' or '2'. `day` (YYYY-MM-DD, UTC) belongs to the day
 * layer. `at` (`2026-12-19T14:05Z`, UTC) is the replay's playhead. `kind`
 * (`likes`, `blocks`…, or '' for every kind) belongs to the day layer, and
 * to the live and replay layers, which never offer `blocks`.
 */
export type GraphQuery = {
	view: string;
	layer: string;
	split: string;
	account: string;
	with: string;
	day: string;
	kind: string;
	at: string;
};
export const GRAPH_QUERY_KEYS = [
	'view',
	'layer',
	'split',
	'account',
	'with',
	'day',
	'kind',
	'at'
] as const;

export const isGraphHash = (hash: string) => hash === HASH;

export function readGraphQuery(url: {
	searchParams: { get(name: string): string | null };
}): GraphQuery {
	const get = (key: string) => url.searchParams.get(key) ?? '';
	return {
		view: get('view'),
		layer: get('layer') || DEFAULT_LAYER,
		split: get('split'),
		account: get('account'),
		with: get('with'),
		day: get('day'),
		kind: get('kind'),
		at: get('at')
	};
}

const settle = { replace: true, reset: false } as const;

/**
 * The query string for `search` with `next` written over it: an empty value
 * takes its key out, and so does the default layer, so the address says
 * only what differs from opening the map.
 */
export function graphSearch(search: string, next: Partial<GraphQuery>): string {
	const params = new URLSearchParams(search);
	for (const [key, value] of Object.entries(next)) {
		if (value && !(key === 'layer' && value === DEFAULT_LAYER)) params.set(key, value);
		else params.delete(key);
	}
	const query = params.toString();
	return query ? `?${query}` : '';
}

export function setGraphQuery(next: Partial<GraphQuery>) {
	const search = graphSearch(intended ?? window.location.search, next);
	const url = `${window.location.pathname}${search}${window.location.hash}`;
	if (url === `${window.location.pathname}${window.location.search}${window.location.hash}`) {
		return;
	}
	intended = search;
	const done = () => {
		if (intended === search) intended = null;
	};
	goto(url, settle).then(done, done);
}

export function openGraph() {
	opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	pushed = true;
	goto(`${window.location.pathname}${window.location.search}${HASH}`, { reset: false });
}

/** The element focus returns to on closing, and the full screen grows out of. */
export const openerOf = () => opener;

/**
 * Closing goes back over the entry opening added, when this page added it,
 * and clears the hash in place when the visitor arrived with it. Going back
 * also restores the query as it was before opening, so what was picked
 * while full screen is written again once the address has settled: the map
 * in the room shows the account the full screen was closed on.
 */
export function closeGraph() {
	const keep = `${window.location.pathname}${window.location.search}`;
	if (pushed && window.location.hash === HASH) {
		pushed = false;
		window.addEventListener(
			'popstate',
			() => {
				// After the router has taken the step back.
				setTimeout(() => {
					const now = `${window.location.pathname}${window.location.search}`;
					if (now !== keep && !window.location.hash) goto(keep, settle);
				}, 0);
			},
			{ once: true }
		);
		window.history.back();
	} else {
		goto(keep, settle);
	}
	opener?.focus();
	opener = null;
}

/**
 * The box of the element the full screen was opened from, as a clip-path,
 * for it to grow out of. Null where there is none on screen.
 */
export function insetOf(el: HTMLElement | null): string | null {
	const r = el?.getBoundingClientRect();
	const w = document.documentElement.clientWidth;
	const h = document.documentElement.clientHeight;
	if (!r || !r.width || r.bottom <= 0 || r.right <= 0 || r.top >= h || r.left >= w) return null;
	const px = (n: number) => `${Math.round(Math.max(0, n))}px`;
	return `inset(${px(r.top)} ${px(w - r.right)} ${px(h - r.bottom)} ${px(r.left)} round 10px)`;
}
