import { describe, expect, it } from 'vitest';
import { readMusic } from './stream.ts';

const DID = 'did:plc:listener';
const message = (payload: Record<string, unknown>) => ({ $type: 'message', payload });
const base = {
	$type: 'network.bsky.jetstream.subscribeEvents#commit',
	did: DID,
	seq: 7,
	time: '2026-12-20T17:21:00.000Z'
};

describe('readMusic', () => {
	it('reads a play made', () => {
		const heard = readMusic(
			message({
				...base,
				operation: 'create',
				collection: 'fm.teal.feed.play',
				rkey: '3n54jutk3r22v',
				record: { trackName: 'Chance', playedTime: '2026-12-20T17:18:00.000Z' }
			})
		);
		expect(heard.seq).toBe(7);
		expect(heard.time).toBe(Date.parse(base.time));
		expect(heard.change).toMatchObject({
			kind: 'play',
			play: { uri: `at://${DID}/fm.teal.feed.play/3n54jutk3r22v`, track: 'Chance' }
		});
	});

	it('reads a play deleted', () => {
		const heard = readMusic(
			message({ ...base, operation: 'delete', collection: 'app.rocksky.scrobble', rkey: 'abc' })
		);
		expect(heard.change).toEqual({ kind: 'unplay', uri: `at://${DID}/app.rocksky.scrobble/abc` });
	});

	it('skips history being imported', () => {
		const heard = readMusic(
			message({
				...base,
				operation: 'create',
				collection: 'fm.teal.feed.play',
				rkey: '3e6ljlixq622t',
				record: { trackName: 'Lloran Mis Muñecas', playedTime: '2016-12-26T08:54:42.000Z' }
			})
		);
		expect(heard.change).toBeNull();
		// It still moves the stream on.
		expect(heard.seq).toBe(7);
	});

	it('reads a "now playing" record written and deleted', () => {
		const record = {
			time: '2026-12-20T17:20:00Z',
			expiry: '2026-12-20T17:24:00Z',
			item: { trackName: 'Chance' }
		};
		expect(
			readMusic(
				message({
					...base,
					operation: 'update',
					collection: 'fm.teal.actor.status',
					rkey: 'self',
					record
				})
			).change
		).toEqual({ kind: 'status', did: DID, collection: 'fm.teal.actor.status', value: record });
		expect(
			readMusic(
				message({
					...base,
					operation: 'delete',
					collection: 'app.rocksky.actor.status',
					rkey: 'self'
				})
			).change
		).toEqual({ kind: 'status', did: DID, collection: 'app.rocksky.actor.status', value: null });
	});

	it('reads what Jetstream says about the stream', () => {
		const heard = readMusic(
			message({
				$type: 'network.bsky.jetstream.subscribeEvents#info',
				name: 'OutdatedCursor',
				message: 'too old'
			})
		);
		expect(heard.info).toEqual({ name: 'OutdatedCursor', message: 'too old' });
	});

	it('skips what it does not read', () => {
		for (const payload of [
			{
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.post',
				rkey: 'x',
				record: { text: 'hi' }
			},
			{
				...base,
				operation: 'create',
				collection: 'fm.teal.feed.play',
				rkey: 'x',
				record: { trackName: '' }
			},
			{
				...base,
				operation: 'update',
				collection: 'fm.teal.actor.status',
				rkey: 'other',
				record: {}
			}
		])
			expect(readMusic(message(payload)).change, JSON.stringify(payload)).toBeNull();
		expect(readMusic(null).change).toBeNull();
	});
});
