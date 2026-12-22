import { describe, expect, it } from 'vitest';
import {
	albumKey,
	baseTitle,
	buckets,
	chart,
	fold,
	listens,
	merge,
	newer,
	readPlay,
	readStatus,
	ROCKSKY_SCROBBLE,
	ROCKSKY_STATUS,
	sameListen,
	serviceName,
	startOfDay,
	TEAL_PLAY,
	TEAL_STATUS,
	tidTime,
	trackKey,
	windowStart,
	within,
	type Play
} from './plays.ts';

const DID = 'did:plc:listener';
const OTHER = 'did:plc:another';

// The shapes below are copied from real records, with the names changed where it doesn't matter.
const tealRecord = (over: Record<string, unknown> = {}) => ({
	$type: 'fm.teal.feed.play',
	trackName: 'Kilby Girl',
	artists: [
		{ artistName: 'The Backseat Lovers', artistMbId: 'mbid:aaaaaaaa-0000-0000-0000-000000000000' }
	],
	releaseName: 'When We Were Friends',
	duration: 290,
	isrc: 'USCGH1936387',
	recordingMbId: 'mbid:11111111-2222-3333-4444-555555555555',
	releaseMbId: 'mbid:66666666-7777-8888-9999-000000000000',
	originUri: 'https://open.spotify.com/track/1170VohRSx6GwE6QDCHPPH',
	musicServiceUri: 'https://open.spotify.com',
	submissionClientAgent: 'piper/v0.0.7',
	playedTime: '2026-12-20T14:08:24.000Z',
	...over
});

const rockskyRecord = (over: Record<string, unknown> = {}) => ({
	$type: 'app.rocksky.scrobble',
	title: 'Kilby Girl',
	artist: 'The Backseat Lovers',
	artists: [{ mbid: 'aaaaaaaa-0000-0000-0000-000000000000', name: 'The Backseat Lovers' }],
	album: 'When We Were Friends',
	albumArtist: 'The Backseat Lovers',
	albumArtUrl: 'https://i.scdn.co/image/ab67616d0000b2738386795a636d72e74c958590',
	duration: 290000,
	spotifyLink: 'https://open.spotify.com/track/1170VohRSx6GwE6QDCHPPH',
	createdAt: '2026-12-20T14:09:30.000Z',
	...over
});

const teal = (rkey: string, over: Record<string, unknown> = {}, did = DID) =>
	readPlay(TEAL_PLAY, `at://${did}/${TEAL_PLAY}/${rkey}`, did, tealRecord(over))!;

const rocksky = (rkey: string, over: Record<string, unknown> = {}, did = DID) =>
	readPlay(ROCKSKY_SCROBBLE, `at://${did}/${ROCKSKY_SCROBBLE}/${rkey}`, did, rockskyRecord(over))!;

describe('reading records', () => {
	it('reads a teal.fm play', () => {
		const play = teal('3n543zrt2a722');
		expect(play).toMatchObject({
			source: 'teal',
			track: 'Kilby Girl',
			artists: ['The Backseat Lovers'],
			album: 'When We Were Friends',
			seconds: 290,
			isrc: 'USCGH1936387',
			recording: '11111111-2222-3333-4444-555555555555',
			release: '66666666-7777-8888-9999-000000000000',
			service: 'open.spotify.com',
			client: 'piper',
			spotify: 'https://open.spotify.com/track/1170VohRSx6GwE6QDCHPPH',
			apple: null,
			at: Date.parse('2026-12-20T14:08:24.000Z')
		});
	});

	it('reads the older list of artist names, and the older service field', () => {
		const play = teal('3n543zrt2a722', {
			artists: undefined,
			artistNames: ['Prof', 'Guest'],
			musicServiceUri: undefined,
			originUri: undefined,
			musicServiceBaseDomain: 'music.youtube.com'
		});
		expect(play.artists).toEqual(['Prof', 'Guest']);
		expect(play.service).toBe('music.youtube.com');
	});

	it('reads a Rocksky scrobble, its length in milliseconds and its cover', () => {
		const play = rocksky('3n54jutk3r22v');
		expect(play).toMatchObject({
			source: 'rocksky',
			seconds: 290,
			albumArtist: 'The Backseat Lovers',
			art: 'https://i.scdn.co/image/ab67616d0000b2738386795a636d72e74c958590',
			spotify: 'https://open.spotify.com/track/1170VohRSx6GwE6QDCHPPH',
			client: 'rocksky'
		});
	});

	it('takes an Apple Music track page as the Apple link, and not an album page', () => {
		const track = teal('3n543zrt2a722', {
			originUri: 'https://music.apple.com/us/album/closer-to-you/1893175128?i=1893175132'
		});
		expect(track.apple).toBe(
			'https://music.apple.com/us/album/closer-to-you/1893175128?i=1893175132'
		);
		expect(track.spotify).toBeNull();
		const album = teal('3n543zrt2a722', {
			originUri: 'https://music.apple.com/us/album/closer-to-you/1893175128'
		});
		expect(album.apple).toBeNull();
	});

	it('dates a play without playedTime by its record key', () => {
		const play = teal('3n54jutk3r22v', { playedTime: undefined });
		expect(play.at).toBe(Date.parse('2026-12-20T17:20:36.173Z'));
	});

	it('leaves out what is not a play', () => {
		expect(readPlay(TEAL_PLAY, 'at://x/y/z', DID, { trackName: '' })).toBeNull();
		expect(readPlay(TEAL_PLAY, 'at://x/y/z', DID, null)).toBeNull();
		expect(readPlay(ROCKSKY_SCROBBLE, 'at://x/y/z', DID, { artist: 'No title' })).toBeNull();
		expect(readPlay('app.bsky.feed.post', 'at://x/y/z', DID, tealRecord())).toBeNull();
	});

	it('drops an ISRC or an MBID that is not one, and a link that is not on the web', () => {
		const play = teal('3n543zrt2a722', {
			isrc: 'not an isrc',
			recordingMbId: 'mbid:nope',
			originUri: 'javascript:alert(1)'
		});
		expect(play.isrc).toBeNull();
		expect(play.recording).toBeNull();
		expect(play.origin).toBeNull();
	});
});

describe('record keys', () => {
	it('reads when a TID was made', () => {
		expect(new Date(tidTime('3n54jutk3r22v')!).toISOString()).toBe('2026-12-20T17:20:36.173Z');
		// Imports can date their keys back to when the track was played.
		expect(new Date(tidTime('3e6ljlixq622t')!).toISOString()).toBe('2016-12-26T08:54:42.000Z');
	});

	it('says nothing for a key that is not a TID', () => {
		expect(tidTime('self')).toBeNull();
		expect(tidTime('track:USCGH1936387')).toBeNull();
	});
});

describe('names', () => {
	it('folds case, accents and punctuation, and keeps every script', () => {
		expect(fold('  Beyoncé — HALO! ')).toBe('beyonce halo');
		expect(fold('宇多田ヒカル')).toBe('宇多田ヒカル');
	});

	it('takes what a title says about its version off, and leaves live recordings alone', () => {
		expect(baseTitle('Bohemian Rhapsody - Remastered 2011')).toBe('Bohemian Rhapsody');
		expect(baseTitle('Halo (feat. Someone)')).toBe('Halo');
		expect(baseTitle('Halo [Deluxe Edition] (Radio Edit)')).toBe('Halo');
		expect(baseTitle('Halo (Live)')).toBe('Halo (Live)');
		expect(baseTitle('(Remastered)')).toBe('(Remastered)');
	});

	it('reads each bracket in a title by itself', () => {
		expect(baseTitle('Halo (Live [Remastered]')).toBe('Halo (Live');
		expect(baseTitle('Halo (Edit')).toBe('Halo (Edit');
	});

	it('groups the same song written two ways', () => {
		expect(trackKey({ artists: ['Queen'], track: 'Bohemian Rhapsody - Remastered 2011' })).toBe(
			trackKey({ artists: ['QUEEN'], track: 'Bohemian Rhapsody' })
		);
	});

	it('groups an album by its artist and its title, and has no album for a play without one', () => {
		expect(
			albumKey({
				album: 'A Night at the Opera (Deluxe Edition)',
				albumArtist: null,
				artists: ['Queen']
			})
		).toBe('queen|a night at the opera');
		expect(albumKey({ album: null, albumArtist: null, artists: ['Queen'] })).toBeNull();
	});
});

describe('one listen written twice', () => {
	it('is a Rocksky scrobble and the teal.fm play Rocksky wrote for it', () => {
		expect(sameListen(teal('3n543zrt2a722'), rocksky('3n54jutk3r22v'))).toBe(true);
	});

	it('is not the same track played again, a track apart', () => {
		const first = teal('3n543zrt2a722');
		const again = teal('3n543zrt2a723', { playedTime: '2026-12-20T14:13:14.000Z' });
		expect(sameListen(first, again)).toBe(false);
	});

	it('is not two people playing the same thing', () => {
		expect(sameListen(teal('3n543zrt2a722'), teal('3n543zrt2a722', {}, OTHER))).toBe(false);
	});

	it('merges what each record knows', () => {
		const one = merge(teal('3n543zrt2a722', { originUri: undefined }), rocksky('3n54jutk3r22v'));
		expect(one.source).toBe('teal');
		expect(one.art).toBe('https://i.scdn.co/image/ab67616d0000b2738386795a636d72e74c958590');
		expect(one.spotify).toBe('https://open.spotify.com/track/1170VohRSx6GwE6QDCHPPH');
		expect(one.isrc).toBe('USCGH1936387');
		expect(one.albumArtist).toBe('The Backseat Lovers');
	});

	it('counts once in the listens, newest first', () => {
		const plays = [
			teal('3n543zrt2a722'),
			rocksky('3n54jutk3r22v'),
			teal('3n543zrt2a724', { trackName: 'Pool House', playedTime: '2026-12-20T14:20:00.000Z' })
		];
		const out = listens(plays);
		expect(out.map((p) => p.track)).toEqual(['Pool House', 'Kilby Girl']);
		expect(out[1].art).not.toBeNull();
	});
});

describe('the charts', () => {
	const plays: Play[] = [
		teal('3n543zrt2a701', { playedTime: '2026-12-20T10:00:00Z' }),
		teal('3n543zrt2a702', { playedTime: '2026-12-20T10:05:00Z' }),
		teal('3n543zrt2a703', { playedTime: '2026-12-20T11:00:00Z' }, OTHER),
		teal('3n543zrt2a704', {
			playedTime: '2026-12-20T12:00:00Z',
			trackName: 'Halo',
			artists: [{ artistName: 'Beyoncé' }],
			releaseName: 'I Am... Sasha Fierce',
			duration: undefined
		}),
		rocksky('3n54jutk3r2aa', {
			createdAt: '2026-12-20T12:30:00Z',
			title: 'Halo - Radio Edit',
			artist: 'Beyonce',
			artists: undefined,
			album: 'I Am... Sasha Fierce',
			albumArtist: 'Beyoncé'
		})
	];
	const c = chart(listens(plays));

	it('counts listens, listeners and artists', () => {
		expect(c.plays).toBe(5);
		expect(c.listeners.map((l) => [l.did, l.plays])).toEqual([
			[DID, 4],
			[OTHER, 1]
		]);
		expect(c.artistCount).toBe(2);
	});

	it('ranks tracks by plays, then by how many played them', () => {
		expect(c.tracks.map((r) => [r.name, r.plays, r.listeners.length])).toEqual([
			['Kilby Girl', 3, 2],
			['Halo', 2, 1]
		]);
	});

	it('credits an artist written two ways as one', () => {
		expect(c.artists.map((r) => [fold(r.name), r.plays])).toEqual([
			['the backseat lovers', 3],
			['beyonce', 2]
		]);
	});

	it('shows a row by the listen that knows most', () => {
		expect(c.tracks[1].example.art).not.toBeNull();
	});

	it('adds up the time listened, and says how many listens had no length', () => {
		expect(c.seconds).toBe(290 * 3 + 290);
		expect(c.unknownLength).toBe(1);
	});
});

describe('windows', () => {
	const now = new Date(2026, 11, 20, 15, 30).getTime();

	it('starts today at midnight and the week seven days back', () => {
		expect(windowStart('today', now)).toBe(new Date(2026, 11, 20).getTime());
		expect(windowStart('week', now)).toBe(now - 7 * 24 * 60 * 60 * 1000);
		expect(startOfDay(now)).toBe(new Date(2026, 11, 20).getTime());
	});

	it('keeps what falls inside, and leaves out what is dated ahead of now', () => {
		const at = (h: number, d = 20) => ({ at: new Date(2026, 11, d, h).getTime() }) as Play;
		const list = [at(23), at(15), at(1), at(12, 19), at(12, 10)];
		expect(within(list, 'today', now)).toHaveLength(2);
		expect(within(list, 'week', now)).toHaveLength(3);
	});

	it('counts by hour today and by day over the week', () => {
		const at = (h: number, d = 20) => ({ at: new Date(2026, 11, d, h, 10).getTime() }) as Play;
		const today = buckets([at(0), at(0), at(15)], 'today', now);
		expect(today).toHaveLength(16);
		expect(today[0].plays).toBe(2);
		expect(today[15].plays).toBe(1);
		const week = buckets([at(9), at(9, 19), at(9, 14)], 'week', now);
		expect(week.map((b) => b.plays)).toEqual([1, 0, 0, 0, 0, 1, 1]);
		expect(week.at(-1)!.at).toBe(new Date(2026, 11, 20).getTime());
	});
});

describe('now playing', () => {
	const now = Date.parse('2026-12-20T17:21:00Z');

	it('reads teal.fm’s status until it expires', () => {
		const value = {
			$type: 'fm.teal.actor.status',
			time: '2026-12-20T17:20:00Z',
			expiry: '2026-12-20T17:24:00Z',
			item: { trackName: 'Chance', artists: [{ artistName: 'Someone' }], duration: 240 }
		};
		expect(readStatus(TEAL_STATUS, DID, value, now)).toMatchObject({
			track: 'Chance',
			artists: ['Someone'],
			since: Date.parse('2026-12-20T17:20:00Z')
		});
		expect(readStatus(TEAL_STATUS, DID, value, Date.parse('2026-12-20T17:25:00Z'))).toBeNull();
	});

	it('reads an emptied teal.fm status as nothing playing', () => {
		const value = {
			time: '2026-12-20T17:20:00Z',
			expiry: '2026-12-20T17:30:00Z',
			item: { artists: [], trackName: '' }
		};
		expect(readStatus(TEAL_STATUS, DID, value, now)).toBeNull();
	});

	it('reads Rocksky’s, running out when the track would end', () => {
		const value = {
			startedAt: '2026-12-20T17:20:35Z',
			track: {
				album: 'EMULATOR',
				albumCoverUrl: 'https://i.scdn.co/image/abc',
				artist: 'DEMO DISC',
				durationMs: 182120,
				name: 'START UP',
				source: 'Spotify'
			}
		};
		expect(readStatus(ROCKSKY_STATUS, DID, value, now)).toMatchObject({
			track: 'START UP',
			art: 'https://i.scdn.co/image/abc',
			service: 'spotify'
		});
		expect(readStatus(ROCKSKY_STATUS, DID, value, Date.parse('2026-12-20T17:24:00Z'))).toBeNull();
	});

	it('leaves out what says it starts later than now, a minute aside', () => {
		const teal = (at: string) => ({
			time: at,
			expiry: '2027-12-20T17:24:00Z',
			item: { trackName: 'Chance', artists: [{ artistName: 'Someone' }] }
		});
		const rocksky = (at: string) => ({
			startedAt: at,
			track: { artist: 'DEMO DISC', name: 'START UP' }
		});
		const soon = '2026-12-20T17:21:30Z';
		const nextYear = '2027-12-20T17:20:00Z';
		expect(readStatus(TEAL_STATUS, DID, teal(soon), now)).toMatchObject({ track: 'Chance' });
		expect(readStatus(ROCKSKY_STATUS, DID, rocksky(soon), now)).toMatchObject({
			track: 'START UP'
		});
		expect(readStatus(TEAL_STATUS, DID, teal(nextYear), now)).toBeNull();
		expect(readStatus(ROCKSKY_STATUS, DID, rocksky(nextYear), now)).toBeNull();
	});

	it('takes whichever started last, with what the other knows about the same track', () => {
		const a = readStatus(
			TEAL_STATUS,
			DID,
			{
				time: '2026-12-20T17:20:00Z',
				expiry: '2026-12-20T17:30:00Z',
				item: { trackName: 'Chance' }
			},
			now
		);
		const b = readStatus(
			ROCKSKY_STATUS,
			DID,
			{
				startedAt: '2026-12-20T17:19:50Z',
				track: {
					name: 'Chance',
					artist: 'X',
					albumCoverUrl: 'https://img.example/c.jpg',
					durationMs: 600000
				}
			},
			now
		);
		expect(newer(a, b)).toMatchObject({ source: 'teal', art: 'https://img.example/c.jpg' });
		expect(newer(a, null)).toBe(a);
	});
});

describe('services', () => {
	it('names the usual ones and leaves a host it doesn’t know as it is', () => {
		expect(serviceName('open.spotify.com')).toBe('Spotify');
		expect(serviceName('music.apple.com')).toBe('Apple Music');
		expect(serviceName('music.youtube.com')).toBe('YouTube Music');
		expect(serviceName('radio.goose.art')).toBe('radio.goose.art');
		expect(serviceName(null)).toBeNull();
	});
});
