/** The Jetstream hosts: which is next, the address each is asked at, and v1's messages read as v2's. */

import { describe, expect, it } from 'vitest';
import { readMusic } from '#lib/listening/stream.ts';
import { readLive } from '#lib/map/live.ts';
import { addressOf, fromV1, HOSTS, nextHost, openMessage, protocolsOf } from './hosts.ts';
import { lanesOf } from './jetstream.ts';
import { readMessage } from './timeline.ts';

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-21T23:00:00Z');
const v2 = HOSTS.findIndex((host) => host.version === 2);
const v1 = HOSTS.findIndex((host) => host.version === 1);
const dids = (n: number) =>
	Array.from({ length: n }, (_, i) => `did:plc:${String(i).padStart(24, 'a')}`);

describe('HOSTS', () => {
	it('has both of Bluesky’s before any backup', () => {
		expect(HOSTS.map((host) => !!host.backup)).toEqual([false, false, true, true]);
	});
	it('says how far back a v1 host goes, since the host itself never does', () => {
		for (const host of HOSTS) expect(host.keeps !== undefined).toBe(host.version === 1);
	});
});

describe('nextHost', () => {
	const recent = NOW - HOUR;
	it('takes the first that hasn’t failed', () => {
		expect(nextHost(new Set(), recent, NOW)).toBe(0);
		expect(nextHost(new Set([0]), recent, NOW)).toBe(1);
		expect(nextHost(new Set([1]), recent, NOW)).toBe(0);
		expect(nextHost(new Set([0, 1]), recent, NOW)).toBe(2);
		expect(nextHost(new Set([0, 1, 2]), recent, NOW)).toBe(3);
	});
	it('passes over one that no longer has what is asked for', () => {
		expect(nextHost(new Set([0, 1, 2]), NOW - 10 * HOUR, NOW)).toBe(0);
		expect(nextHost(new Set([0, 1]), NOW - 10 * HOUR, NOW)).toBe(2);
		expect(nextHost(new Set([0, 1]), NOW - 30 * HOUR, NOW)).toBe(0);
	});
	it('starts over when every one has failed', () => {
		expect(nextHost(new Set([0, 1, 2, 3]), recent, NOW)).toBe(0);
	});
});

describe('addressOf', () => {
	const ask = [['did:plc:a', 'did:plc:b'], 123, ['app.bsky.feed.post', 'fm.teal.*']] as const;
	it('asks v2 in its own words', () => {
		const url = new URL(addressOf(HOSTS[v2], ...ask));
		expect(url.host).toBe(HOSTS[v2].name);
		expect(url.pathname).toBe('/xrpc/network.bsky.jetstream.subscribeEvents');
		expect(url.searchParams.getAll('kinds')).toEqual(['commit']);
		expect(url.searchParams.getAll('dids')).toEqual(ask[0]);
		expect(url.searchParams.getAll('collections')).toEqual(ask[2]);
		expect(url.searchParams.get('cursor')).toBe('123');
		expect(protocolsOf(HOSTS[v2])).toEqual(['xrpc.v1.json']);
	});
	it('asks v1 in its', () => {
		const url = new URL(addressOf(HOSTS[v1], ...ask));
		expect(url.host).toBe(HOSTS[v1].name);
		expect(url.pathname).toBe('/subscribe');
		expect([...new Set(url.searchParams.keys())]).toEqual([
			'wantedCollections',
			'wantedDids',
			'cursor'
		]);
		expect(url.searchParams.getAll('wantedDids')).toEqual(ask[0]);
		expect(url.searchParams.getAll('wantedCollections')).toEqual(ask[2]);
		// A browser drops a socket that asks for a subprotocol the server doesn't answer.
		expect(protocolsOf(HOSTS[v1])).toEqual([]);
	});
	it('stays well under the 8 KB an address can be, on every host', () => {
		for (const host of HOSTS)
			for (const lane of lanesOf(dids(600)))
				expect(addressOf(host, lane, NOW * 1000, ['app.bsky.feed.post']).length).toBeLessThan(7600);
	});
});

describe('fromV1', () => {
	const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
	const at = '2026-12-21T22:59:00.000Z';
	const v1Message = (commit: Record<string, unknown>) => ({
		did,
		time_us: Date.parse('2026-12-21T22:59:01.234Z') * 1000 + 567,
		kind: 'commit',
		commit: { rev: '3n57', operation: 'create', rkey: '3mxyz', cid: 'bafy', ...commit }
	});

	it('gives the Feed a post, with when it was seen', () => {
		const heard = readMessage(
			fromV1(
				v1Message({
					collection: 'app.bsky.feed.post',
					record: { text: 'hello', createdAt: at }
				})
			)
		);
		expect(heard.change).toEqual({
			kind: 'post',
			uri: `at://${did}/app.bsky.feed.post/3mxyz`,
			did,
			at: Date.parse(at),
			reply: null
		});
		expect(heard.time).toBe(Date.parse('2026-12-21T22:59:01.234Z'));
		// v1 has no sequence numbers: a lane there goes by time.
		expect(heard.seq).toBeNull();
	});
	it('gives the Feed a delete, which has no record', () => {
		const heard = readMessage(
			fromV1(v1Message({ operation: 'delete', collection: 'app.bsky.feed.repost', cid: undefined }))
		);
		expect(heard.change).toMatchObject({
			kind: 'delete',
			uri: `at://${did}/app.bsky.feed.repost/3mxyz`
		});
	});
	it('gives the Map a like', () => {
		const subject = { uri: 'at://did:plc:bbbb/app.bsky.feed.post/3mabc', cid: 'bafy' };
		const heard = readLive(
			fromV1(v1Message({ collection: 'app.bsky.feed.like', record: { subject, createdAt: at } }))
		);
		expect(heard.change).toMatchObject([{ kind: 'likes', actor: did, subject: 'did:plc:bbbb' }]);
	});
	it('gives the listening room a play', () => {
		const record = { trackName: 'Chance', playedTime: at };
		const heard = readMusic(
			fromV1(v1Message({ collection: 'fm.teal.feed.play', rkey: '3mplay', record }))
		);
		expect(heard.change).toMatchObject({ kind: 'play', play: { track: 'Chance' } });
	});
	it('gives an identity event only its time', () => {
		const heard = readMessage(fromV1({ did, time_us: 1_797_894_151_703_967, kind: 'identity' }));
		expect(heard).toEqual({ change: null, time: 1_797_894_151_703, seq: null, info: null });
	});
	it('passes over what isn’t a v1 message', () => {
		for (const raw of [
			null,
			'x',
			[],
			{},
			{ kind: 'commit' },
			{ kind: 'commit', time_us: 1, commit: 'x' },
			{ kind: 'identity', time_us: Number.MAX_VALUE }
		])
			expect(readMessage(fromV1(raw))).toEqual({ change: null, time: null, seq: null, info: null });
	});
});

describe('openMessage', () => {
	const empty = { change: null, time: null, seq: null, info: null };
	const time = '2026-12-21T22:59:00.000Z';
	const commit = { $type: 'network.bsky.jetstream.subscribeEvents#commit', seq: 7, time };

	it('opens a commit, with where it puts the stream', () => {
		expect(openMessage({ $type: 'message', payload: commit })).toEqual({
			base: { ...empty, time: Date.parse(time), seq: 7 },
			commit
		});
	});
	it('has no commit to give for anything else, and says what the stream says of itself', () => {
		const info = { $type: 'x#info', name: 'OutdatedCursor', message: 'Older than is kept' };
		expect(openMessage({ payload: info })).toEqual({
			base: { ...empty, info: { name: info.name, message: info.message } },
			commit: null
		});
		expect(openMessage({ payload: { ...commit, $type: 'x#identity' } })).toEqual({
			base: { ...empty, time: Date.parse(time), seq: 7 },
			commit: null
		});
		for (const raw of [null, 'x', [], {}, { payload: null }, { payload: [] }])
			expect(openMessage(raw)).toEqual({ base: empty, commit: null });
	});
});
