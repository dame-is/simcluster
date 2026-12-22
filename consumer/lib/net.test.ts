/**
 * Reading the public network (net.ts): which addresses are asked, how long a
 * server is waited for, how much of an answer is read, and when a collection's
 * records count as read. The network is stood in for, apart from local servers
 * that compress an answer, point elsewhere or stand in for DNS.
 */

import { createSocket } from 'node:dgram';
import { Resolver } from 'node:dns/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	didDocUrl,
	dnsAnswers,
	getDoc,
	getJson,
	pdsOf,
	publicHost,
	readCollection,
	textOf,
	type FetchJson
} from './net.ts';

const PLC = 'https://plc.example';
const DID = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('publicHost', () => {
	it('is a domain name, and never an IP address or a name only a local network has', () => {
		expect(publicHost('ada.bsky.social')).toBe(true);
		for (const h of [
			'localhost',
			'printer.local',
			'10.0.0.1',
			'[::1]',
			'x.internal',
			'a..b',
			'host',
			'example.com:8443',
			'example.com/x'
		]) {
			expect(publicHost(h), h).toBe(false);
		}
	});
});

describe('didDocUrl', () => {
	it('is the PLC directory for a did:plc, and the host itself for a did:web', () => {
		expect(didDocUrl(DID, PLC)).toBe(`${PLC}/${DID}`);
		expect(didDocUrl('did:web:cara.example.com')).toBe(
			'https://cara.example.com/.well-known/did.json'
		);
		expect(didDocUrl('did:web:Cara.Example.com')).toBe(
			'https://cara.example.com/.well-known/did.json'
		);
	});

	it('is null for a did:web that isn’t a public host by itself', () => {
		for (const did of [
			'did:web:localhost',
			'did:web:localhost%3A8443',
			'did:web:127.0.0.1',
			'did:web:example.com%3A8443',
			'did:web:example.com%2Fx',
			'did:web:example.com:user:cara',
			'did:web:x%',
			'did:key:z6Mk'
		]) {
			expect(didDocUrl(did), did).toBeNull();
		}
	});
});

describe('pdsOf', () => {
	const from = (serviceEndpoint: string) =>
		pdsOf(DID, PLC, async () => ({
			status: 200,
			body: { id: DID, service: [{ id: '#atproto_pds', serviceEndpoint }] },
			headers: new Headers()
		}));

	it('is the address the document gives, with a port if it has one', async () => {
		expect(await from('https://pds.example.com')).toBe('https://pds.example.com');
		expect(await from('https://pds.example.com/')).toBe('https://pds.example.com');
		expect(await from('https://pds.example.com:8443')).toBe('https://pds.example.com:8443');
	});

	it('is null unless that is https on a public host', async () => {
		for (const address of [
			'http://pds.example.com',
			'https://localhost',
			'https://10.0.0.1',
			'https://[::1]',
			'https://ada:x@pds.example.com',
			'pds.example.com',
			''
		]) {
			expect(await from(address), address).toBeNull();
		}
	});
});

describe('getJson', () => {
	const answers = (...replies: (() => Response)[]) => {
		const asked: RequestInit[] = [];
		vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
			asked.push(init);
			return replies[Math.min(asked.length, replies.length) - 1]();
		});
		return asked;
	};
	const busy = (seconds: string) => () =>
		new Response(null, { status: 429, headers: { 'retry-after': seconds } });

	it('waits as long as a server asks, up to five minutes', async () => {
		vi.useFakeTimers();
		const asked = answers(busy('20'), busy('2000000'), () => new Response('{"ok":true}'));
		const got = getJson('https://pds.example.com');
		await vi.advanceTimersByTimeAsync(19_000);
		expect(asked).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(asked).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(5 * 60_000);
		expect(asked).toHaveLength(3);
		expect(await got).toMatchObject({ status: 200, body: { ok: true } });
	});

	it('tries a DID document twice, seconds apart, and follows no redirect', async () => {
		vi.useFakeTimers();
		const asked = answers(busy('2000000'));
		const got = getDoc('https://plc.example/x');
		await vi.advanceTimersByTimeAsync(2000);
		expect((await got).status).toBe(429);
		expect(asked.map((init) => init.redirect)).toEqual(['manual', 'manual']);
	});

	it('gives up by the time it is given, and starts no wait that would outlast it', async () => {
		vi.useFakeTimers();
		const asked = answers(busy('300'));
		const until = Date.now() + 12 * 60_000;
		const got = getJson('https://pds.example.com', { until });
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect((await got).status).toBe(429);
		expect(asked).toHaveLength(3);
		await vi.advanceTimersByTimeAsync(2 * 60_000);
		expect((await getJson('https://pds.example.com', { until })).status).toBe(0);
		expect(asked).toHaveLength(3);
	});

	it('reads no did:web document from a host whose DNS doesn’t answer', async () => {
		const asked = answers(() => new Response('{}'));
		const silent = Object.assign(new Error('silent'), { code: 'ETIMEOUT' });
		vi.spyOn(Resolver.prototype, 'resolve4').mockRejectedValue(silent);
		vi.spyOn(Resolver.prototype, 'resolve6').mockRejectedValue(silent);
		expect((await getDoc('https://cara.example.com/.well-known/did.json')).status).toBe(0);
		expect(asked).toHaveLength(0);
		expect((await getDoc(`${PLC}/${DID}`)).status).toBe(200);
	});

	it('gives a good answer it can’t read as status 0, never as an empty 200', async () => {
		answers(() => new Response('<!doctype html>'));
		expect((await getJson('https://pds.example.com')).status).toBe(0);
		answers(() => new Response('[1, 2, 3]'));
		expect((await getJson('https://pds.example.com', { most: 5 })).status).toBe(0);
	});

	it('keeps the status of a refusal, with its body where that is JSON', async () => {
		answers(() => new Response('{"error":"RepoNotFound"}', { status: 400 }));
		expect(await getJson('https://pds.example.com')).toMatchObject({
			status: 400,
			body: { error: 'RepoNotFound' }
		});
		answers(() => new Response('no', { status: 404 }));
		expect(await getJson('https://pds.example.com')).toMatchObject({ status: 404, body: null });
	});

	it('measures an answer after it is decompressed', async () => {
		const packed = gzipSync(JSON.stringify({ x: 'a'.repeat(1024 * 1024) }));
		const server = createServer((_req, res) => {
			res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' });
			res.end(packed);
		});
		await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
		const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
		try {
			expect((await getJson(url)).status).toBe(200);
			expect(await getDoc(url)).toMatchObject({
				status: 0,
				body: { error: 'the answer is too long' }
			});
		} finally {
			server.closeAllConnections();
			server.close();
		}
	});
});

describe('dnsAnswers', () => {
	/** A resolver whose only server is a local one, which answers as `reply` does. */
	async function dnsWith(reply: (query: Buffer) => Buffer | null) {
		const socket = createSocket('udp4');
		socket.on('message', (query, from) => {
			const answer = reply(query);
			if (answer) socket.send(answer, from.port, from.address);
		});
		await new Promise<void>((done) => socket.bind(0, '127.0.0.1', done));
		const dns = new Resolver({ timeout: 60_000, tries: 1 });
		dns.setServers([`127.0.0.1:${socket.address().port}`]);
		return { dns, close: () => socket.close() };
	}

	it('is false for a server that says nothing, within two seconds', async () => {
		const { dns, close } = await dnsWith(() => null);
		try {
			const start = performance.now();
			expect(await dnsAnswers('cara.example.com', dns)).toBe(false);
			expect(performance.now() - start).toBeLessThan(3000);
		} finally {
			close();
		}
	});

	it('is true for one that says there is no such name', async () => {
		const { dns, close } = await dnsWith((query) => {
			const answer = Buffer.from(query);
			answer.writeUInt16BE(0x8183, 2); // an answer, and NXDOMAIN
			return answer;
		});
		try {
			expect(await dnsAnswers('cara.example.com', dns)).toBe(true);
		} finally {
			close();
		}
	});
});

describe('textOf', () => {
	it('reads characters split across chunks, and stops past the limit', async () => {
		const bytes = new TextEncoder().encode('héllo 🎉');
		let cancelled = false;
		const answer = () =>
			new Response(
				new ReadableStream({
					start(controller) {
						for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
						controller.close();
					}
				})
			);
		expect(await textOf(answer(), bytes.length)).toBe('héllo 🎉');
		expect(await textOf(answer(), bytes.length - 1)).toBeNull();
		const endless = new Response(
			new ReadableStream({
				pull: (controller) => controller.enqueue(new Uint8Array(100)),
				cancel: () => void (cancelled = true)
			})
		);
		expect(await textOf(endless, 1000)).toBeNull();
		expect(cancelled).toBe(true);
	});
});

describe('readCollection', () => {
	const FOLLOW = 'app.bsky.graph.follow';
	const page = (cursor?: string, records = 1) => ({
		status: 200,
		body: {
			cursor,
			records: Array.from({ length: records }, (_, i) => ({ uri: `at://${DID}/${FOLLOW}/${i}` }))
		},
		headers: new Headers()
	});
	const read = (get: FetchJson) =>
		readCollection('https://pds.example.com', DID, FOLLOW, () => {}, get);

	it('reads pages until there is no cursor, or a page is empty', async () => {
		const cursorOf = (url: string) => new URL(url).searchParams.get('cursor');
		expect(await read(async (url) => (cursorOf(url) ? page() : page('a')))).toBe(2);
		expect(await read(async (url) => (cursorOf(url) ? page('b', 0) : page('a')))).toBe(1);
	});

	it('takes a whole collection in one answer, and goes on past a page it can’t read', async () => {
		expect(await read(async () => page(undefined, 990))).toBe(990);
		const odd = { ...page('b'), body: { cursor: 'b', records: [{ message: 'x' }] } };
		expect(await read(async (url) => (url.includes('cursor') ? page() : odd))).toBe(1);
	});

	it('fails when a good answer has no list in it', async () => {
		const down = { status: 200, body: { message: 'Down for maintenance' }, headers: new Headers() };
		await expect(read(async () => down)).rejects.toMatchObject({
			status: 0,
			message: expect.stringMatching(/no list/)
		});
	});

	it('reads from the account’s own server only', async () => {
		const asked: string[] = [];
		const server = createServer((req, res) => {
			asked.push(new URL(req.url!, 'http://x').pathname);
			if (req.url === '/elsewhere') return res.end('{"records":[]}');
			res.writeHead(302, { location: '/elsewhere' });
			res.end();
		});
		await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
		const pds = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		try {
			await expect(readCollection(pds, DID, FOLLOW, () => {})).rejects.toMatchObject({
				status: 302
			});
			expect(asked).toEqual(['/xrpc/com.atproto.repo.listRecords']);
		} finally {
			server.closeAllConnections();
			server.close();
		}
	});

	it('fails, rather than give part of a list as all of it, when the pages don’t end', async () => {
		await expect(read(async () => page('same'))).rejects.toMatchObject({
			status: 0,
			message: expect.stringMatching(/same cursor/)
		});
		let n = 0;
		const { records } = page('', 1000).body;
		const more = async () => ({ ...page(), body: { cursor: String(n++), records } });
		await expect(read(more)).rejects.toMatchObject({
			status: 0,
			message: expect.stringMatching(/500000 records/)
		});
		expect(n).toBe(501);
	});
});
