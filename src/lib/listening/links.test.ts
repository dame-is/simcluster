import { describe, expect, it } from 'vitest';
import {
	albumLinks,
	appleFor,
	coverCandidates,
	plyrTrackLink,
	readLookup,
	smallApple,
	spotifyFor
} from './links.ts';

const item = {
	track: 'Kilby Girl',
	artists: ['The Backseat Lovers'],
	spotify: null as string | null,
	apple: null as string | null
};

describe('links out', () => {
	it('goes straight to the track when the record knows where it is', () => {
		const known = { ...item, spotify: 'https://open.spotify.com/track/1170VohRSx6GwE6QDCHPPH' };
		expect(spotifyFor(known)).toEqual({ url: known.spotify, exact: true });
	});

	it('takes BridgeBeats’ page where the record has none', () => {
		const bridged = {
			spotify: null,
			apple: 'https://music.apple.com/us/album/kilby-girl/1517139758?i=1517139762',
			art: null
		};
		expect(appleFor(item, bridged)).toEqual({ url: bridged.apple, exact: true });
	});

	it('searches for the artist and the title otherwise', () => {
		expect(spotifyFor(item)).toEqual({
			url: 'https://open.spotify.com/search/The%20Backseat%20Lovers%20Kilby%20Girl',
			exact: false
		});
		expect(appleFor(item).url).toBe(
			'https://music.apple.com/search?term=The%20Backseat%20Lovers%20Kilby%20Girl'
		);
	});

	it('searches for an album by its artist and title', () => {
		expect(albumLinks('When We Were Friends', 'The Backseat Lovers').spotify).toBe(
			'https://open.spotify.com/search/The%20Backseat%20Lovers%20When%20We%20Were%20Friends'
		);
	});

	it('sends a plyr.fm track to plyr.fm by its record’s address', () => {
		expect(plyrTrackLink('did:plc:abc', '3n53lzbzp672q')).toBe(
			'https://plyr.fm/at/did:plc:abc/fm.plyr.track/3n53lzbzp672q'
		);
	});
});

describe('covers', () => {
	it('tries the record’s own, then BridgeBeats’, then the Cover Art Archive’s', () => {
		expect(
			coverCandidates(
				{ art: 'https://i.scdn.co/image/abc', release: '66666666-7777-8888-9999-000000000000' },
				{ spotify: null, apple: null, art: 'https://is1-ssl.mzstatic.com/x/3000x3000bb.jpg' }
			)
		).toEqual([
			'https://i.scdn.co/image/abc',
			'https://is1-ssl.mzstatic.com/x/300x300bb.jpg',
			'https://coverartarchive.org/release/66666666-7777-8888-9999-000000000000/front-250'
		]);
		expect(coverCandidates({ art: null, release: null })).toEqual([]);
	});

	it('asks Apple for a small picture', () => {
		expect(
			smallApple('https://is1-ssl.mzstatic.com/image/thumb/a/b/cover.jpg/3000x3000bb.jpg')
		).toBe('https://is1-ssl.mzstatic.com/image/thumb/a/b/cover.jpg/300x300bb.jpg');
		expect(smallApple('https://i.scdn.co/image/abc')).toBe('https://i.scdn.co/image/abc');
	});
});

describe('BridgeBeats', () => {
	// Copied from link.bridgebeats.lookup/track:USCGH1936387.
	const record = {
		$type: 'link.bridgebeats.lookup',
		lookedUpAt: '2026-11-30T22:55:25.7677861+00:00',
		results: [
			{
				artUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/63/cover.jpg/3000x3000bb.jpg',
				artist: 'The Backseat Lovers',
				externalId: 'USCGH1936387',
				isAlbum: false,
				provider: 'appleMusic',
				title: 'Kilby Girl',
				url: 'https://music.apple.com/us/album/kilby-girl/1517139758?i=1517139762'
			},
			{
				artUrl: 'https://i.scdn.co/image/ab67616d0000b2738386795a636d72e74c958590',
				artist: 'The Backseat Lovers',
				externalId: 'USCGH1936387',
				isAlbum: false,
				provider: 'spotify',
				title: 'Kilby Girl',
				url: 'https://open.spotify.com/track/1170VohRSx6GwE6QDCHPPH'
			}
		]
	};

	it('reads a track’s pages and cover from its lookup record', () => {
		expect(readLookup('USCGH1936387', record)).toEqual({
			spotify: 'https://open.spotify.com/track/1170VohRSx6GwE6QDCHPPH',
			apple: 'https://music.apple.com/us/album/kilby-girl/1517139758?i=1517139762',
			art: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/63/cover.jpg/3000x3000bb.jpg'
		});
	});

	it('reads nothing from a record for another track, or one that is not a lookup', () => {
		expect(readLookup('GBUM71029604', record)).toBeNull();
		expect(readLookup('USCGH1936387', { results: 'nope' })).toBeNull();
		expect(readLookup('USCGH1936387', null)).toBeNull();
	});
});
