/**
 * Where a link to Bluesky opens: bsky.app, or another app that shows the
 * same posts and profiles. The list, and how each app spells a profile's or
 * a post's address, come from Aturi's catalog of Atmosphere apps
 * (@aturi.to/waypoints, https://aturi.to). This file picks out the apps
 * that read Bluesky's data and turns a link into one for the app chosen. It
 * makes no requests, so it has tests.
 */

import {
	CATEGORY_ORDER,
	matchSupportedUrl,
	WAYPOINT_CATEGORIES_DATA,
	WAYPOINT_DESTINATIONS_DATA,
	WAYPOINT_ORDER,
	type WaypointData
} from '@aturi.to/waypoints';

export type Client = {
	id: string;
	name: string;
	/** The app's own address, without the scheme: bsky.app, deer.social. */
	host: string;
	/** Which kind of app it is, in the catalog's words (Bluesky clients, Bluesky forks…). */
	group: string;
	/** One of the apps listed first (FEATURED), rather than under "More apps". */
	featured: boolean;
};

/** The app a link opens in until someone chooses another. */
export const DEFAULT_CLIENT = 'bluesky';

/**
 * Aturi, which the catalog files with other Atmosphere apps, opens a record
 * on a page of its own that lists every app that can show it. It goes last,
 * under a heading of its own, for someone who would rather pick each time.
 */
export const EVERY_APP = 'aturi';

/** The catalog's headings, in this site's sentence case: "Bluesky Clients" becomes "Bluesky clients". */
const sentenceCase = (name: string) =>
	name.replace(/(?<=\s)(?!Bluesky\b)\p{Lu}/gu, (letter) => letter.toLowerCase());

const groupName = (waypoint: WaypointData) =>
	waypoint.id === EVERY_APP
		? 'Pick each time'
		: sentenceCase(WAYPOINT_CATEGORIES_DATA[waypoint.category]?.name ?? waypoint.category);

/** The app's address, read off the link it makes for a profile. */
function hostOf(waypoint: WaypointData): string {
	try {
		return new URL(waypoint.getUrl('bsky.app') ?? '').host.replace(/^www\./, '');
	} catch {
		return '';
	}
}

/**
 * The apps listed first, in this order. Every other app the catalog has for
 * Bluesky goes under "More apps".
 *
 * Parfait (parfait.social) has its place here already, but it shows only
 * once Aturi's catalog lists it: the site takes each app and how to link to
 * it from the catalog, and version 0.1.4 does not have it. When a version
 * that does comes out, update the package; if the catalog gives Parfait
 * another id than `parfait`, change it here.
 */
export const FEATURED: readonly string[] = [
	'bluesky',
	'blacksky',
	'impro',
	'anisota',
	'mu',
	'parfait',
	'lea'
];

/**
 * Where an app goes in the list: the featured ones first, in their order,
 * then the rest by the catalog's own order of kinds, with Aturi's page last.
 */
function rank(waypoint: WaypointData): number {
	const featured = FEATURED.indexOf(waypoint.id);
	if (featured >= 0) return featured - FEATURED.length;
	return waypoint.id === EVERY_APP ? Infinity : CATEGORY_ORDER.indexOf(waypoint.category);
}

/**
 * The apps that show Bluesky's posts and profiles: those the catalog puts in
 * its `bluesky-social` family, which is how it says two apps read the same
 * records. The featured ones first, then the rest grouped by kind, in the
 * catalog's order within each.
 */
export const CLIENTS: readonly Client[] = WAYPOINT_ORDER.map((id) => WAYPOINT_DESTINATIONS_DATA[id])
	.filter(
		(w): w is WaypointData =>
			!!w &&
			w.redirectCompat.includes('bluesky-social') &&
			w.supportedTypes.includes('profile') &&
			w.supportedTypes.includes('post')
	)
	.sort((a, b) => rank(a) - rank(b))
	.map((w) => ({
		id: w.id,
		name: w.name,
		host: hostOf(w),
		group: groupName(w),
		featured: FEATURED.includes(w.id)
	}));

/** The apps listed first. */
export const FEATURED_CLIENTS: readonly Client[] = CLIENTS.filter((c) => c.featured);

/** The other apps, in their groups, in order. */
export const CLIENT_GROUPS: readonly { name: string; clients: Client[] }[] = CLIENTS.filter(
	(c) => !c.featured
).reduce<{ name: string; clients: Client[] }[]>((groups, client) => {
	const last = groups.at(-1);
	if (last?.name === client.group) last.clients.push(client);
	else groups.push({ name: client.group, clients: [client] });
	return groups;
}, []);

/** An app on the list by its id, or the default one. */
export const clientById = (id: string | null | undefined): Client =>
	CLIENTS.find((c) => c.id === id) ?? CLIENTS.find((c) => c.id === DEFAULT_CLIENT)!;

/** Whether an id names an app on the list. */
export const isClient = (id: unknown): id is string =>
	typeof id === 'string' && CLIENTS.some((c) => c.id === id);

/** An account's profile in an app: by DID, which outlasts a change of handle. */
export function profileIn(clientId: string, did: string): string {
	const waypoint = WAYPOINT_DESTINATIONS_DATA[clientById(clientId).id];
	return waypoint?.getUrl(did, undefined, undefined, did) ?? `https://bsky.app/profile/${did}`;
}

/**
 * A link to bsky.app, made into the same link in another app. Only a profile
 * or a post is changed, and only when the catalog reads every part of the
 * address: a feed or a starter pack is not something it models (it would
 * read a feed's address as its maker's profile), so those, and anything it
 * does not recognise, stay as they are.
 */
export function linkIn(clientId: string, href: string): string {
	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return href;
	}
	if (url.host !== 'bsky.app') return href;
	const match = matchSupportedUrl(url);
	const parsed = match?.parsed;
	if (!parsed || (parsed.type !== 'profile' && parsed.type !== 'post')) return href;
	const bluesky = WAYPOINT_DESTINATIONS_DATA[DEFAULT_CLIENT];
	const args = [parsed.handle, parsed.collection, parsed.rkey, parsed.did] as const;
	// Read back for bsky.app, the address has to come out as it went in, or something was dropped.
	if (
		bluesky?.getUrl(...args)?.replace(/\/$/, '') !==
		`${url.origin}${url.pathname}`.replace(/\/$/, '')
	)
		return href;
	return WAYPOINT_DESTINATIONS_DATA[clientById(clientId).id]?.getUrl(...args) ?? href;
}
