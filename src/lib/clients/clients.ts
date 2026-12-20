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
import {
	getPreferredClientUrl,
	type ClientLinkTarget,
	type DeclaredClient
} from './preferred-clients.ts';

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

/**
 * bsky.app: the app whose addresses the site writes its Bluesky links in,
 * and where a link goes when nothing else can open it. Until someone picks
 * an app or has declared one, links are written for it and pressing one
 * asks which app to open it in (`ASK`).
 */
export const DEFAULT_CLIENT = 'bluesky';

/**
 * Asking each time: pressing a Bluesky link opens a short list of apps
 * beside it (./LinkPicker.svelte). What happens until someone picks an app
 * or has declared one, and a choice of its own for someone who would rather
 * be asked whatever they declared.
 */
export const ASK = 'ask';

/**
 * Aturi, which the catalog files with other Atmosphere apps, opens a record
 * on a page of its own that lists every app that can show it. It goes last,
 * under a heading of its own: a way to pick each time on Aturi's page,
 * rather than in the list this site opens (`ASK`).
 */
export const EVERY_APP = 'aturi';

/** The catalog's headings, in this site's sentence case: "Bluesky Clients" becomes "Bluesky clients". */
const sentenceCase = (name: string) =>
	name.replace(/(?<=\s)(?!Bluesky\b)\p{Lu}/gu, (letter) => letter.toLowerCase());

const groupName = (waypoint: WaypointData) =>
	waypoint.id === EVERY_APP
		? 'On Aturi’s page'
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

/** Whether a value is a choice the site keeps: an app on the list, or asking each time. */
export const isChoice = (value: unknown): value is string => value === ASK || isClient(value);

/** An account's profile in an app: by DID, which outlasts a change of handle. */
export function profileIn(clientId: string, did: string): string {
	const waypoint = WAYPOINT_DESTINATIONS_DATA[clientById(clientId).id];
	return waypoint?.getUrl(did, undefined, undefined, did) ?? `https://bsky.app/profile/${did}`;
}

/** What a bsky.app link points at, when another app could show it too. */
export type Target = ClientLinkTarget & { kind: 'profile' | 'post'; handle: string };

/**
 * What a link to bsky.app points at, when it is something another app can
 * show: a profile or a post, and only when the catalog reads every part of
 * the address. A feed or a starter pack is not something it models (it
 * would read a feed's address as its maker's profile), so those, and
 * anything it does not recognise, give null.
 */
export function targetOf(href: string): Target | null {
	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return null;
	}
	if (url.host !== 'bsky.app') return null;
	const parsed = matchSupportedUrl(url)?.parsed;
	if (!parsed?.handle || (parsed.type !== 'profile' && parsed.type !== 'post')) return null;
	const bluesky = WAYPOINT_DESTINATIONS_DATA[DEFAULT_CLIENT];
	// Read back for bsky.app, the address has to come out as it went in, or something was dropped.
	if (
		bluesky
			?.getUrl(parsed.handle, parsed.collection, parsed.rkey, parsed.did)
			?.replace(/\/$/, '') !== `${url.origin}${url.pathname}`.replace(/\/$/, '')
	)
		return null;
	const did = parsed.did ?? (parsed.handle.startsWith('did:') ? parsed.handle : undefined);
	return {
		kind: parsed.type,
		handle: parsed.handle,
		did,
		collection: parsed.collection,
		rkey: parsed.rkey
	};
}

/**
 * A link to bsky.app, made into the same link in another app. Only a
 * profile or a post is changed (`targetOf`); anything else stays as it is.
 */
export function linkIn(clientId: string, href: string): string {
	const target = targetOf(href);
	if (!target) return href;
	return (
		WAYPOINT_DESTINATIONS_DATA[clientById(clientId).id]?.getUrl(
			target.handle,
			target.collection,
			target.rkey,
			target.did
		) ?? href
	);
}

/**
 * A link to bsky.app, made into the same link in an app someone declared
 * (./preferred-clients.ts): from the declaration's own templates, with the
 * catalog's filling any it leaves out. The link stays as it is when the app
 * can't show it.
 */
export function linkInDeclared(declared: DeclaredClient, href: string): string {
	const target = targetOf(href);
	return (target && getPreferredClientUrl(declared, target)) || href;
}

/** An account's profile in an app someone declared, or on bsky.app when that app can't show it. */
export function profileInDeclared(declared: DeclaredClient, did: string): string {
	return getPreferredClientUrl(declared, { did, handle: did }) ?? profileIn(DEFAULT_CLIENT, did);
}

/** What to call an app someone declared: its name, or its address. */
export function declaredName(declared: DeclaredClient): string {
	if (declared.name?.trim()) return declared.name.trim();
	try {
		return new URL(declared.url).host.replace(/^www\./, '');
	} catch {
		return declared.url;
	}
}
