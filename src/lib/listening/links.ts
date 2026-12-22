/**
 * Where a track, an album or an artist can be opened: Spotify and Apple
 * Music, and a picture of its cover.
 *
 * A link goes straight to the track when one is known: from the record
 * itself first, then from BridgeBeats (bridge.svelte.ts). Otherwise it is a
 * search on the service, which may not land on the same recording.
 *
 * Pure, so it can be tested without a browser.
 */

import { bareMbid, type Play } from './plays.ts';

export type Bridged = { spotify: string | null; apple: string | null; art: string | null };

export type Out = {
	url: string;
	/** Whether it goes to the track itself, or is a search for it. */
	exact: boolean;
};

type Linkable = Pick<Play, 'track' | 'artists' | 'spotify' | 'apple'>;

const query = (...words: (string | null | undefined)[]) =>
	words
		.filter((w): w is string => !!w)
		.join(' ')
		.trim();

const spotifySearch = (q: string) => `https://open.spotify.com/search/${encodeURIComponent(q)}`;

/** Apple works out the visitor's storefront from the address without one. */
const appleSearch = (q: string) => `https://music.apple.com/search?term=${encodeURIComponent(q)}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const https = (value: unknown) =>
	typeof value === 'string' && value.startsWith('https://') ? value : null;

/** What a BridgeBeats lookup record says about a track, if it is the record for this ISRC. */
export function readLookup(isrc: string, value: unknown): Bridged | null {
	if (!value || typeof value !== 'object') return null;
	const results: Json[] = Array.isArray((value as Json).results) ? (value as Json).results : [];
	const mine = results.filter(
		(r) => r && !r.isAlbum && String(r.externalId ?? '').toUpperCase() === isrc
	);
	const of = (provider: string) => mine.find((r) => r.provider === provider);
	const spotify = https(of('spotify')?.url);
	const apple = https(of('appleMusic')?.url);
	const art = https(of('appleMusic')?.artUrl) ?? https(of('spotify')?.artUrl);
	return spotify || apple || art
		? {
				spotify: spotify && /^https:\/\/open\.spotify\.com\/track\//.test(spotify) ? spotify : null,
				apple: apple && /^https:\/\/music\.apple\.com\//.test(apple) ? apple : null,
				art
			}
		: null;
}

export function spotifyFor(item: Linkable, bridged?: Bridged | null): Out {
	const exact = item.spotify ?? bridged?.spotify ?? null;
	if (exact) return { url: exact, exact: true };
	return { url: spotifySearch(query(item.artists[0], item.track)), exact: false };
}

export function appleFor(item: Linkable, bridged?: Bridged | null): Out {
	const exact = item.apple ?? bridged?.apple ?? null;
	if (exact) return { url: exact, exact: true };
	return { url: appleSearch(query(item.artists[0], item.track)), exact: false };
}

/** Albums and artists are always searches: no record says where their pages are. */
export const albumLinks = (album: string, artist: string | null) => {
	const q = query(artist, album);
	return { spotify: spotifySearch(q), apple: appleSearch(q) };
};

export const artistLinks = (artist: string) => ({
	spotify: spotifySearch(artist),
	apple: appleSearch(artist)
});

/**
 * Pictures that may be the cover, best first. The Cover Art Archive has none
 * for some releases, so a picture that fails to load gives way to the next
 * (Art.svelte).
 */
export function coverCandidates(
	item: Pick<Play, 'art' | 'release'>,
	bridged?: Bridged | null
): string[] {
	const out: string[] = [];
	if (item.art) out.push(item.art);
	if (bridged?.art) out.push(smallApple(bridged.art));
	const release = bareMbid(item.release);
	if (release) out.push(`https://coverartarchive.org/release/${release}/front-250`);
	return out;
}

/** Apple's pictures are addressed by size ("…/3000x3000bb.jpg"), and the room shows them small. */
export function smallApple(url: string): string {
	return url.replace(/\/\d+x\d+(bb|cc|sr)?\.(jpg|png|webp)$/i, '/300x300bb.$2');
}

/** A record's address on plyr.fm, which sends it on to the track's page there. */
export const plyrTrackLink = (did: string, rkey: string) =>
	`https://plyr.fm/at/${did}/fm.plyr.track/${rkey}`;
