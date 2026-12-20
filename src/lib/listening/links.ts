/**
 * Where a track, an album or an artist can be opened: Spotify and Apple
 * Music, and a picture of its cover.
 *
 * A link goes straight to the track when one is known, and is a search
 * otherwise. What is known, best first:
 *
 *   1. what the record itself says: about half the cluster's teal.fm plays
 *      in December 2026 were written with the Spotify or Apple Music page
 *      they were played on, and Rocksky's scrobbles carry a Spotify link;
 *   2. BridgeBeats (bridgebeats.link), which keeps a public record for each
 *      track someone has looked up there, filed under its ISRC, with its
 *      Spotify and Apple Music pages (bridge.svelte.ts reads them);
 *   3. a search on the service for the artist and the title, which always
 *      works but may not land on the same recording.
 *
 * Pure, so it can be tested without a browser.
 */

import { bareMbid, type Play } from './plays.ts';

/** What BridgeBeats knows about a track. */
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

export const spotifySearch = (q: string) =>
	`https://open.spotify.com/search/${encodeURIComponent(q)}`;

/** Apple works out the visitor's storefront from the address without one. */
export const appleSearch = (q: string) =>
	`https://music.apple.com/search?term=${encodeURIComponent(q)}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const https = (value: unknown) =>
	typeof value === 'string' && value.startsWith('https://') ? value : null;

/**
 * What a BridgeBeats lookup record says about a track, if it is the record
 * for this ISRC: its Spotify and Apple Music pages, and a cover.
 */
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

/** A track on Spotify. */
export function spotifyFor(item: Linkable, bridged?: Bridged | null): Out {
	const exact = item.spotify ?? bridged?.spotify ?? null;
	if (exact) return { url: exact, exact: true };
	return { url: spotifySearch(query(item.artists[0], item.track)), exact: false };
}

/** A track on Apple Music. */
export function appleFor(item: Linkable, bridged?: Bridged | null): Out {
	const exact = item.apple ?? bridged?.apple ?? null;
	if (exact) return { url: exact, exact: true };
	return { url: appleSearch(query(item.artists[0], item.track)), exact: false };
}

/** An album, searched for on each: no record says where an album's page is. */
export const albumLinks = (album: string, artist: string | null) => {
	const q = query(artist, album);
	return { spotify: spotifySearch(q), apple: appleSearch(q) };
};

/** An artist, searched for on each. */
export const artistLinks = (artist: string) => ({
	spotify: spotifySearch(artist),
	apple: appleSearch(artist)
});

/**
 * Pictures that may be the cover, best first: the record's own, BridgeBeats',
 * and the Cover Art Archive's for the MusicBrainz release, which has none
 * for some releases. A picture that fails to load gives way to the next.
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

/**
 * Apple's pictures are addressed by size ("…/3000x3000bb.jpg"). The room
 * shows them small, so it asks for a small one.
 */
export function smallApple(url: string): string {
	return url.replace(/\/\d+x\d+(bb|cc|sr)?\.(jpg|png|webp)$/i, '/300x300bb.$2');
}

/** A record's address on plyr.fm, which sends it on to the track's page there. */
export const plyrTrackLink = (did: string, rkey: string) =>
	`https://plyr.fm/at/${did}/fm.plyr.track/${rkey}`;

/** An artist's page on plyr.fm. */
export const plyrArtistLink = (actor: string) => `https://plyr.fm/u/${actor}`;
