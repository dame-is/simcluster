import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { learnServer, lookUpWith, serverOf, warmServers } from './servers.ts';

/**
 * Where accounts' servers are, against a pretend directory: each test uses
 * accounts of its own, since what is found is kept for the visit.
 */

/** A DID like the directory's, one for each number. */
const LETTERS = 'abcdefghijklmnopqrstuvwxyz234567';
const did = (n: number) =>
	`did:plc:${Array.from({ length: 24 }, (_, i) => LETTERS[Math.floor(n / 32 ** i) % 32]).join('')}`;
const doc = (id: string, pds: string) => ({
	id,
	service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds }]
});

let asked: string[];
let answers: Map<string, unknown>;

beforeEach(() => {
	asked = [];
	answers = new Map();
	vi.stubGlobal('fetch', async (url: string) => {
		asked.push(url);
		const found = answers.get(url);
		return { ok: found !== undefined, json: async () => found };
	});
});

afterEach(() => {
	lookUpWith(null);
	vi.unstubAllGlobals();
});

describe('an account’s server', () => {
	it('is read from its DID document, once however often it is asked for', async () => {
		answers.set(`https://plc.directory/${did(0)}`, doc(did(0), 'https://pds.example/'));
		expect(await Promise.all([serverOf(did(0)), serverOf(did(0))])).toEqual([
			'https://pds.example',
			'https://pds.example'
		]);
		expect(await serverOf(did(0))).toBe('https://pds.example');
		expect(asked).toEqual([`https://plc.directory/${did(0)}`]);
	});

	it('is looked for again when it could not be found', async () => {
		expect(await serverOf(did(1))).toBeNull();
		answers.set(`https://plc.directory/${did(1)}`, doc(did(1), 'https://pds.example'));
		expect(await serverOf(did(1))).toBe('https://pds.example');
		expect(asked).toHaveLength(2);
	});

	it('is not looked for at all for a kind of DID the site does not resolve', async () => {
		const lookup = vi.fn(async () => doc('did:key:z6Mk', 'https://pds.example'));
		expect(await serverOf('did:key:z6Mk')).toBeNull();
		lookUpWith(lookup);
		expect(await serverOf('did:key:z6Mk')).toBeNull();
		expect(asked).toEqual([]);
		expect(lookup).not.toHaveBeenCalled();
	});

	it('goes through the spaces’ own lookup once there is one, and asks nothing itself', async () => {
		const lookup = vi.fn(async (id: string) => doc(id, 'https://theirs.example'));
		lookUpWith(lookup);
		expect(await serverOf(did(2))).toBe('https://theirs.example');
		expect(await serverOf(did(2))).toBe('https://theirs.example');
		expect(lookup).toHaveBeenCalledTimes(1);
		expect(lookup).toHaveBeenCalledWith(did(2), expect.any(AbortSignal));
		expect(asked).toEqual([]);
	});

	it('is null when the spaces’ lookup fails, and is looked for again', async () => {
		const lookup = vi.fn<(id: string) => Promise<unknown>>(async () => {
			throw new Error('no such account');
		});
		lookUpWith(lookup);
		expect(await serverOf(did(3))).toBeNull();
		lookup.mockImplementation(async (id) => doc(id, 'https://theirs.example'));
		expect(await serverOf(did(3))).toBe('https://theirs.example');
	});

	it('is what the spaces found, when they found it first', async () => {
		learnServer(did(4), 'https://learned.example');
		expect(await serverOf(did(4))).toBe('https://learned.example');
		expect(asked).toEqual([]);
	});

	it('keeps what the spaces found while a lookup that then fails was on its way', async () => {
		let fail = () => {};
		lookUpWith(() => new Promise((_, reject) => (fail = () => reject(new Error('slow')))));
		const first = serverOf(did(5));
		learnServer(did(5), 'https://learned.example');
		fail();
		expect(await first).toBeNull();
		expect(await serverOf(did(5))).toBe('https://learned.example');
	});
});

describe('looking servers up ahead', () => {
	it('looks each account up once, and whoever asks next has the answer', async () => {
		const lookup = vi.fn(async (id: string) => doc(id, 'https://theirs.example'));
		lookUpWith(lookup);
		const people = [did(6), did(7), did(8)];
		await warmServers([...people, did(6)]);
		expect(lookup).toHaveBeenCalledTimes(3);
		expect(await serverOf(did(7))).toBe('https://theirs.example');
		expect(lookup).toHaveBeenCalledTimes(3);
	});

	it('does not ask for more than a couple of dozen at a time', async () => {
		let flying = 0;
		let most = 0;
		lookUpWith(async (id) => {
			most = Math.max(most, ++flying);
			await new Promise((done) => setTimeout(done, 1));
			flying--;
			return doc(id, 'https://theirs.example');
		});
		const many = Array.from({ length: 60 }, (_, i) => did(100 + i));
		await warmServers(many);
		expect(most).toBe(24);
	});
});
