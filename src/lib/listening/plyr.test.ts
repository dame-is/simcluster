import { describe, expect, it } from 'vitest';
import { blobUrl, clockTime, likedTrack, readTrack } from './plyr.ts';

const DID = 'did:plc:xbtmt2zjwlrfegqvch7fboei';
const URI = `at://${DID}/fm.plyr.track/3n53lzbzp672q`;
const PDS = 'https://zds.zzstoatzz.io';

// Copied from real records.
const onPds = {
	$type: 'fm.plyr.track',
	album: 'ELASTIC ARTS HOLIDAY PARTY',
	artist: 'nate',
	audioBlob: {
		$type: 'blob',
		ref: { $link: 'bafkreihg5nqsf3dueip5dlaivl6mlxzoutthc6gbollbtzzhics3er6m6i' },
		mimeType: 'audio/x-m4a',
		size: 11026380
	},
	createdAt: '2026-12-20T08:37:18.840Z',
	duration: 656,
	fileType: 'm4a',
	imageUrl:
		'https://zds.zzstoatzz.io/xrpc/com.atproto.sync.getBlob?did=did%3Aplc%3Axbtmt2zjwlrfegqvch7fboei&cid=bafkreig6a245pykdw37og2v63dozvjnlhznwr2ktrmfagjxgixz2rvvysi',
	tags: ['live'],
	title: 'KVL II'
};

const onPlyr = {
	$type: 'fm.plyr.track',
	album: 'Gilgamesh (2014)',
	title: 'Journey',
	artist: 'Graham',
	audioUrl: 'https://audio.plyr.fm/audio/27394936fd7100b0.mp3',
	duration: 138,
	fileType: 'mp3',
	createdAt: '2026-06-10T17:27:25.134430Z'
};

describe('plyr.fm tracks', () => {
	it('plays a blob from the host that keeps it', () => {
		const track = readTrack(URI, onPds, PDS)!;
		expect(track.audio).toBe(
			blobUrl(PDS, DID, 'bafkreihg5nqsf3dueip5dlaivl6mlxzoutthc6gbollbtzzhics3er6m6i')
		);
		expect(track).toMatchObject({
			title: 'KVL II',
			artist: 'nate',
			seconds: 656,
			tags: ['live'],
			adult: false,
			link: `https://plyr.fm/at/${DID}/fm.plyr.track/3n53lzbzp672q`
		});
	});

	it('plays from plyr.fm’s store when the record says where, even with a blob', () => {
		expect(readTrack(URI, onPlyr, PDS)!.audio).toBe(onPlyr.audioUrl);
		expect(readTrack(URI, { ...onPds, audioUrl: onPlyr.audioUrl }, PDS)!.audio).toBe(
			onPlyr.audioUrl
		);
	});

	it('leaves out tracks kept for supporters, for people signed in, or in a private space', () => {
		expect(readTrack(URI, { ...onPlyr, supportGate: { type: 'owner' } }, PDS)).toBeNull();
		expect(readTrack(URI, { ...onPlyr, supportGate: { type: 'signed_in' } }, PDS)).toBeNull();
		expect(
			readTrack(URI, { ...onPds, audioBlob: undefined, audioSpace: 'at://x' }, PDS)
		).toBeNull();
	});

	it('leaves out a track with no audio, or no title', () => {
		expect(readTrack(URI, { ...onPds, audioBlob: undefined }, PDS)).toBeNull();
		expect(readTrack(URI, { ...onPlyr, title: '' }, PDS)).toBeNull();
	});

	it('marks a track its maker labelled for adults', () => {
		const labelled = {
			...onPlyr,
			labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'sexual' }] }
		};
		expect(readTrack(URI, labelled, PDS)!.adult).toBe(true);
	});

	it('reads which track a like is for', () => {
		expect(likedTrack({ subject: { uri: URI, cid: 'x' } })).toBe(URI);
		expect(likedTrack({ subject: { uri: `at://${DID}/app.bsky.feed.post/abc` } })).toBeNull();
		expect(likedTrack({})).toBeNull();
	});
});

describe('times', () => {
	it('writes a length as a clock would', () => {
		expect(clockTime(0)).toBe('0:00');
		expect(clockTime(187.9)).toBe('3:07');
		expect(clockTime(3729)).toBe('1:02:09');
	});
});
