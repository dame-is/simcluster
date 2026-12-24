import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SvelteSet } from 'svelte/reactivity';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import { clock } from '#lib/data/clock.svelte.ts';
import { COLLECTIONS } from './config.ts';
import { LANES } from './lanes.ts';
import { Opening } from './opening.svelte.ts';
import { make, type Write } from './records.ts';
import { uriOf } from './addresses.ts';
import { labelRecord } from './labels.ts';
import type { Stroke } from '#lib/data/types.ts';
import { bodyOf, type TapeBody } from '#lib/create/record.ts';
import { blank, trackOf } from '#lib/create/tape.ts';

/**
 * The shared rooms against a pretend space: the space library is swapped for
 * a fake that serves a writer set and repos from memory, so the polling,
 * pulling and writing can be checked without a network.
 */

const fake = vi.hoisted(() => {
	type Stored = { collection: string; rkey: string; record: unknown; cid: string };
	type Repo = { rev: string; records: Map<string, Stored> };
	/** A write on its way, and how it can end: `lose` has it kept and its answer lost, `drop` never arrive. */
	type Held = { op: string; rkey: string } & Record<
		'pass' | 'refuse' | 'lose' | 'drop',
		() => void
	>;
	const state = {
		repos: new Map<string, Repo>(),
		/** The writer set: each repo's latest update, by space revision. */
		writers: new Map<string, { spaceRev: string; repoRev: string }>(),
		pulls: [] as string[],
		/** The repos whose presence record alone was asked for. */
		glances: [] as string[],
		/** Repos whose whole pull, or presence record, waits until the promise here settles. */
		holdPull: new Map<string, Promise<void>>(),
		holdGlance: new Map<string, Promise<void>>(),
		down: new Set<string>(),
		/** While this is a list, a write waits in it until a test lets it through or refuses it. */
		held: null as Held[] | null,
		missing: false,
		/** The group's host turns the asking away, as it does past its limit. */
		busy: false,
		refuseWrites: false,
		/** The member's server refuses every write as one their sign-in does not allow. */
		unscoped: false,
		writes: [] as { op: string; collection: string; rkey: string }[]
	};

	/** A revision, as a server makes them: a TID of the time now, each later than the last. */
	const S32 = '234567abcdefghijklmnopqrstuvwxyz';
	let last = 0;
	function rev() {
		last = Math.max(Date.now() * 1000, last + 1);
		let n = BigInt(last) << 10n;
		let out = '';
		for (let i = 0; i < 13; i++) {
			out = S32[Number(n & 31n)] + out;
			n >>= 5n;
		}
		return out;
	}

	function touch(repo: string) {
		const r = state.repos.get(repo)!;
		r.rev = rev();
		state.writers.set(repo, { spaceRev: rev(), repoRev: r.rev });
	}

	function put(repo: string, collection: string, rkey: string, record: unknown) {
		if (!state.repos.has(repo)) state.repos.set(repo, { rev: '', records: new Map() });
		const r = state.repos.get(repo)!;
		r.records.set(`${collection}/${rkey}`, {
			collection,
			rkey,
			record,
			cid: `cid-${Math.random().toString(36).slice(2)}`
		});
		touch(repo);
	}

	function remove(repo: string, collection: string, rkey: string) {
		state.repos.get(repo)?.records.delete(`${collection}/${rkey}`);
		touch(repo);
	}

	const refusal = (error: string, status: number) =>
		Object.assign(new Error(error), { error, status });

	class SpaceReader {
		static openSpace() {
			return new this();
		}
		async *writers(options: { cursor?: string } = {}) {
			if (state.missing) throw refusal('SpaceNotFound', 400);
			if (state.busy) throw refusal('RateLimitExceeded', 429);
			for (const [repo, w] of state.writers) {
				if (options.cursor && w.spaceRev <= options.cursor) continue;
				yield { $type: 'com.atproto.space.defs#repoWrite', repo, ...w };
			}
		}
		async pullRepo({ repo }: { repo: string }) {
			state.pulls.push(repo);
			await state.holdPull.get(repo);
			if (state.down.has(repo)) throw new Error('server down');
			const r = state.repos.get(repo)!;
			return {
				type: 'snapshot',
				head: { rev: r.rev, state: new Uint8Array() },
				records: [...r.records.values()]
			};
		}
		/** One record, as it was when asked for, however long the answer takes. */
		async getRecord(collection: string, rkey: string, { repo }: { repo: string }) {
			state.glances.push(repo);
			const stored = state.repos.get(repo)?.records.get(`${collection}/${rkey}`);
			await state.holdGlance.get(repo);
			if (state.down.has(repo)) throw new Error('server down');
			if (!stored) throw refusal('RecordNotFound', 400);
			return {
				body: { uri: `${repo}/${collection}/${rkey}`, cid: stored.cid, value: stored.record }
			};
		}
	}

	/** The member's server takes a write or refuses it, at once or when a test says. */
	async function take(op: string, collection: string, rkey: string, carryOut: () => void) {
		state.writes.push({ op, collection, rkey });
		const { held } = state;
		if (held) {
			await new Promise<void>((pass, fail) => {
				const drop = () => fail(new TypeError('Failed to fetch'));
				held.push({
					op,
					rkey,
					pass,
					refuse: () => fail(refusal('InvalidRequest', 400)),
					drop,
					lose: () => (carryOut(), drop())
				});
			});
		}
		if (state.unscoped) throw refusal('ScopeMissingError', 403);
		if (state.refuseWrites) throw refusal('InvalidRequest', 400);
		carryOut();
		return {};
	}

	class SpaceClient extends SpaceReader {
		did = 'did:plc:me';
		createRecord(record: { $type: string }, rkey: string) {
			return take('create', record.$type, rkey, () =>
				put('did:plc:me', record.$type, rkey, record)
			);
		}
		putRecord(record: { $type: string }, rkey: string) {
			return take('put', record.$type, rkey, () => put('did:plc:me', record.$type, rkey, record));
		}
		deleteRecord(collection: string, rkey: string) {
			return take('delete', collection, rkey, () => remove('did:plc:me', collection, rkey));
		}
	}

	return { state, put, remove, SpaceReader, SpaceClient };
});

vi.mock('@atproto/lex-space', () => ({
	SpaceReader: fake.SpaceReader,
	SpaceClient: fake.SpaceClient
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

/** What the browser kept of the last visit (./saved.ts), and what it has been given to keep. */
const kept = vi.hoisted(() => ({
	repos: [] as { repo: string; rev: string; state: Uint8Array; records: string }[],
	dropped: 0
}));
vi.mock('./saved.ts', async (real) => ({
	...(await real<typeof import('./saved.ts')>()),
	readRepos: async () => ({ repos: kept.repos, whole: kept.repos.length > 0 }),
	writeRepos: async () => true,
	dropSpace: async () => void kept.dropped++
}));

/** What the group's host has of the whole space (./whole.ts): nothing, unless a test says. */
const whole = vi.hoisted(() => ({
	list: null as import('./copy.ts').Copied[] | null,
	/** The older records, handed over once `more` is called, and what kind they are. */
	older: [] as import('./copy.ts').Copied[],
	short: [] as string[],
	more: () => {},
	asked: 0
}));
vi.mock('./whole.ts', async (real) => ({
	...(await real<typeof import('./whole.ts')>()),
	readWhole: async (...[, , , , got]: Parameters<typeof import('./whole.ts').readWhole>) => {
		whole.asked++;
		if (!whole.list) return;
		got(whole.list, new Set(whole.short));
		if (!whole.short.length) return;
		await new Promise<void>((done) => (whole.more = done));
		got(whole.older, new Set());
	}
}));

const ME = 'did:plc:me';
const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';

const session = {
	did: ME,
	fetchHandler: vi.fn()
} as unknown as OAuthSession;

/** One after the other. */
const chain = (a: () => void, b: () => void) => () => (a(), b());

/** Put a record into someone's repo, as their own server would. */
function seed(repo: string, write: Write | null) {
	if (!write) throw new Error('the record did not fit its lexicon');
	fake.put(repo, write.collection, write.rkey, write.record);
}

async function open(options: import('./rooms.svelte.ts').SharedRoomsOptions = {}) {
	const { SharedRooms } = await import('./rooms.svelte.ts');
	const rooms = new SharedRooms(session, options);
	await vi.advanceTimersByTimeAsync(0);
	return rooms;
}

const texts = (rooms: { db: { messages: { text: string }[] } }) =>
	rooms.db.messages.map((m) => m.text);

/** The member's writes, leaving out presence, which is written whenever they are around. */
const writes = () => fake.state.writes.filter((w) => w.collection !== COLLECTIONS.presence);

/** The member's presence writes, by what they did. */
const presenceWrites = () =>
	fake.state.writes.filter((w) => w.collection === COLLECTIONS.presence).map((w) => w.op);

beforeEach(() => {
	vi.useFakeTimers();
	// The site's clock ticks only in a window, so each test sets it.
	clock.now = Date.now();
	vi.stubGlobal('document', {
		visibilityState: 'visible',
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	});
	const s = fake.state;
	s.repos.clear();
	s.writers.clear();
	s.pulls = [];
	s.glances = [];
	s.holdPull.clear();
	s.holdGlance.clear();
	s.down.clear();
	s.held = null;
	s.missing = false;
	s.busy = false;
	s.refuseWrites = false;
	s.unscoped = false;
	s.writes = [];
	kept.repos = [];
	kept.dropped = 0;
	whole.list = null;
	whole.older = [];
	whole.short = [];
	whole.asked = 0;
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('SharedRooms', () => {
	it('reads every writer’s records and goes live', async () => {
		seed(ADA, make.message('first', Date.now() - 2000));
		seed(BO, make.message('second', Date.now() - 1000));
		const rooms = await open();
		expect(rooms.status).toBe('live');
		expect(texts(rooms)).toEqual(['first', 'second']);
		rooms.close();
	});

	it('pulls only the repos that changed since last time', async () => {
		seed(ADA, make.message('first', Date.now() - 2000));
		seed(BO, make.message('second', Date.now() - 1000));
		const rooms = await open();
		fake.state.pulls = [];
		seed(BO, make.message('third'));
		await vi.advanceTimersByTimeAsync(20_000);
		// Their own repo changes too, as they say where they are.
		expect(fake.state.pulls.filter((repo) => repo !== ME)).toEqual([BO]);
		expect(texts(rooms)).toEqual(['first', 'second', 'third']);
		rooms.close();
	});

	it('asks every two seconds in the chat or at the whiteboard, and every twenty elsewhere', async () => {
		seed(ADA, make.message('first', Date.now() - 1000));
		const rooms = await open();
		rooms.quicken(true);
		await vi.advanceTimersByTimeAsync(2_000);
		seed(ADA, make.message('second'));
		await vi.advanceTimersByTimeAsync(2_000);
		expect(texts(rooms)).toEqual(['first', 'second']);
		rooms.quicken(false);
		await vi.advanceTimersByTimeAsync(2_000);
		seed(ADA, make.message('third'));
		await vi.advanceTimersByTimeAsync(10_000);
		expect(texts(rooms)).toEqual(['first', 'second']);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(texts(rooms)).toEqual(['first', 'second', 'third']);
		rooms.close();
	});

	it('goes on asking once a minute in a tab out of view, and at once when it is back', async () => {
		seed(ADA, make.message('first', Date.now() - 2000));
		const rooms = await open();
		rooms.quicken(true);
		const heard = vi.mocked(document.addEventListener).mock.calls;
		const turned = heard.find(([type]) => type === 'visibilitychange')![1] as () => void;
		const seen = (visibilityState: string) => {
			Object.assign(document, { visibilityState });
			turned();
		};

		seen('hidden');
		seed(ADA, make.message('second'));
		await vi.advanceTimersByTimeAsync(59_000);
		expect(texts(rooms)).toEqual(['first']);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(texts(rooms)).toEqual(['first', 'second']);

		seed(ADA, make.message('third'));
		seen('visible');
		await vi.advanceTimersByTimeAsync(1);
		expect(texts(rooms)).toEqual(['first', 'second', 'third']);
		rooms.close();
	});

	it('waits longer than that after a round that failed, even in the chat', async () => {
		seed(ADA, make.message('from ada', Date.now() - 2000));
		const rooms = await open();
		rooms.quicken(true);
		await vi.advanceTimersByTimeAsync(500);
		seed(ADA, make.message('later'));
		fake.state.busy = true;
		await vi.advanceTimersByTimeAsync(2_000);
		expect(rooms.error).toBe('The rooms could not be read just now. Trying again.');
		fake.state.busy = false;
		await vi.advanceTimersByTimeAsync(9_000);
		expect(texts(rooms)).toEqual(['from ada']);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(texts(rooms)).toEqual(['from ada', 'later']);
		expect(rooms.error).toBeNull();
		rooms.close();
	});

	it('does not let one member’s server hold up the rest, and tries it again', async () => {
		seed(ADA, make.message('from ada', Date.now() - 2000));
		seed(BO, make.message('from bo', Date.now() - 1000));
		fake.state.down.add(ADA);
		const rooms = await open();
		expect(rooms.status).toBe('live');
		expect(texts(rooms)).toEqual(['from bo']);
		fake.state.down.clear();
		await vi.advanceTimersByTimeAsync(20_000);
		expect(texts(rooms)).toEqual(['from ada', 'from bo']);
		rooms.close();
	});

	it('says the rooms could not be read, when nobody’s server answered, and not that they are empty', async () => {
		seed(ADA, make.message('from ada', Date.now() - 2000));
		fake.state.down.add(ADA);
		const rooms = await open();
		expect(rooms.status).toBe('error');
		expect(rooms.error).toBe('The rooms could not be read just now. Trying again.');
		fake.state.down.clear();
		await vi.advanceTimersByTimeAsync(20_000);
		expect(rooms.status).toBe('live');
		expect(rooms.error).toBeNull();
		expect(texts(rooms)).toEqual(['from ada']);
		rooms.close();
	});

	it('shows a write at once and sends it to the member’s own repo', async () => {
		const rooms = await open();
		const id = rooms.say('hello');
		expect(id).toMatch(/^did:plc:me\/[a-z2-7]{13}$/);
		expect(texts(rooms)).toEqual(['hello']);
		await vi.advanceTimersByTimeAsync(0);
		expect(writes()).toEqual([
			{ op: 'create', collection: COLLECTIONS.message, rkey: id!.split('/')[1] }
		]);
		await vi.advanceTimersByTimeAsync(1000);
		expect(texts(rooms)).toEqual(['hello']);
		rooms.close();
	});

	it('takes a refused write back and says so', async () => {
		const rooms = await open();
		fake.state.refuseWrites = true;
		rooms.say('will not save');
		expect(texts(rooms)).toEqual(['will not save']);
		await vi.advanceTimersByTimeAsync(0);
		expect(texts(rooms)).toEqual([]);
		expect(rooms.error).toMatch(/did not save/);
		expect(rooms.refused).toMatchObject([{ text: 'will not save', channel: 'chat' }]);
		rooms.close();
	});

	it('says a line in a room’s channel, and hands a refused one back to that channel', async () => {
		const rooms = await open();
		rooms.say('in the polls', 'polls');
		expect(rooms.db.messages.map((m) => [m.text, m.channel])).toEqual([['in the polls', 'polls']]);
		fake.state.refuseWrites = true;
		rooms.say('also the polls', 'polls');
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.takeRefused('chat')).toEqual([]);
		expect(rooms.takeRefused('polls')).toMatchObject([
			{ text: 'also the polls', channel: 'polls' }
		]);
		expect(rooms.refused).toEqual([]);
		rooms.close();
	});

	it('keeps every refused line until its own channel takes it back', async () => {
		const rooms = await open();
		fake.state.refuseWrites = true;
		rooms.say('one');
		rooms.say('for the polls', 'polls');
		rooms.say('two');
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.takeRefused('chat').map((line) => line.text)).toEqual(['one', 'two']);
		expect(rooms.takeRefused('polls').map((line) => line.text)).toEqual(['for the polls']);
		expect(rooms.takeRefused('chat')).toEqual([]);
		rooms.close();
	});

	it('replies to a line, and hands a refused reply back with the line it answered', async () => {
		const rooms = await open();
		const first = rooms.say('tea or coffee?');
		rooms.say('tea', 'chat', first);
		expect(rooms.db.messages.map((m) => [m.text, m.parent])).toEqual([
			['tea or coffee?', undefined],
			['tea', first]
		]);
		fake.state.refuseWrites = true;
		rooms.say('coffee, actually', 'chat', first);
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.refused).toMatchObject([
			{ text: 'coffee, actually', channel: 'chat', parent: first }
		]);
		rooms.close();
	});

	describe('a line with pictures', () => {
		const CID = 'bafkreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a';
		const upload = vi.mocked(session.fetchHandler);
		const picture = (alt = '') => ({
			blob: new Blob(['abc'], { type: 'image/jpeg' }),
			width: 40,
			height: 30,
			alt
		});
		/** The member's server takes an upload and hands back its blob, as JSON has one. */
		const taken = () =>
			new Response(
				JSON.stringify({
					blob: { $type: 'blob', ref: { $link: CID }, mimeType: 'image/jpeg', size: 3 }
				})
			);
		const refused = (error: string, status: number) =>
			new Response(JSON.stringify({ error, message: error }), { status });

		beforeEach(() => {
			upload.mockReset();
			upload.mockImplementation(async () => taken());
		});

		it('uploads each picture to the member’s server, then says the line with them', async () => {
			const rooms = await open();
			const said = await rooms.sayWith(
				'look',
				'polls',
				null,
				[picture('a heron'), picture()],
				['nudity']
			);
			expect(said).toHaveProperty('id');
			expect(upload.mock.calls.map(([path]) => path)).toEqual([
				'/xrpc/com.atproto.repo.uploadBlob',
				'/xrpc/com.atproto.repo.uploadBlob'
			]);
			expect(rooms.db.messages).toMatchObject([
				{
					text: 'look',
					channel: 'polls',
					pictures: [
						{ repo: ME, blob: CID, mime: 'image/jpeg', alt: 'a heron', width: 40, height: 30 },
						{ repo: ME, blob: CID, alt: '' }
					],
					warnings: ['nudity']
				}
			]);
			expect(writes()).toEqual([
				{ op: 'create', collection: COLLECTIONS.message, rkey: expect.any(String) }
			]);
			rooms.close();
		});

		it('shows the member their own pictures from memory, without fetching them back', async () => {
			const rooms = await open();
			await rooms.sayWith('', 'chat', null, [picture()], []);
			const held = rooms.pictures.hold(ME, CID, 'image/jpeg');
			expect(held.url).toMatch(/^blob:/);
			expect(held.loading).toBe(false);
			rooms.close();
		});

		it('writes nothing when a picture does not upload, and says why', async () => {
			const rooms = await open();
			upload.mockImplementationOnce(async () => refused('InvalidRequest', 500));
			expect(await rooms.sayWith('look', 'chat', null, [picture()], [])).toEqual({
				problem: 'A picture didn’t upload. Try again in a moment.'
			});
			upload.mockImplementationOnce(async () => refused('ScopeMissingError', 403));
			const unscoped = await rooms.sayWith('look', 'chat', null, [picture()], []);
			expect(unscoped).toMatchObject({ problem: expect.stringContaining('Sign out and in again') });
			upload.mockImplementationOnce(async () => refused('PayloadTooLarge', 413));
			const large = await rooms.sayWith('look', 'chat', null, [picture()], []);
			expect(large).toMatchObject({ problem: expect.stringContaining('too large') });
			expect(rooms.db.messages).toEqual([]);
			expect(writes()).toEqual([]);
			rooms.close();
		});

		it('tells whoever sent it when the line itself is refused, and hands back no words for pictures alone', async () => {
			const rooms = await open();
			fake.state.refuseWrites = true;
			const back = vi.fn();
			const said = await rooms.sayWith('', 'chat', null, [picture()], [], back);
			expect(said).toHaveProperty('id');
			await vi.advanceTimersByTimeAsync(0);
			expect(back).toHaveBeenCalledTimes(1);
			expect(rooms.db.messages).toEqual([]);
			expect(rooms.takeRefused('chat')).toMatchObject([{ text: '', channel: 'chat' }]);
			rooms.close();
		});

		it('says nothing once the rooms have closed while the pictures were uploading', async () => {
			const rooms = await open();
			let pass: (answer: Response) => void = () => {};
			upload.mockImplementationOnce(() => new Promise<Response>((done) => (pass = done)));
			const saying = rooms.sayWith('look', 'chat', null, [picture()], []);
			rooms.close();
			pass(taken());
			expect(await saying).toEqual({ problem: 'The rooms have closed.' });
			expect(writes()).toEqual([]);
		});

		it('takes back a line of the member’s own', async () => {
			const rooms = await open();
			const said = await rooms.sayWith('look', 'chat', null, [picture()], []);
			await vi.advanceTimersByTimeAsync(0);
			const rkey = 'id' in said ? said.id.slice(said.id.lastIndexOf('/') + 1) : '';
			rooms.removeLine(rkey);
			await vi.advanceTimersByTimeAsync(0);
			expect(rooms.db.messages).toEqual([]);
			expect(writes().map((w) => w.op)).toEqual(['create', 'delete']);
			rooms.close();
		});
	});

	it('says where the member is once live, under one key', async () => {
		const rooms = await open();
		rooms.show(true);
		rooms.go('chat');
		await vi.advanceTimersByTimeAsync(2500);
		const presence = fake.state.writes.filter((w) => w.collection === COLLECTIONS.presence);
		expect(presence.length).toBeGreaterThanOrEqual(1);
		expect(new Set(presence.map((w) => `${w.op} ${w.rkey}`))).toEqual(new Set(['put self']));
		rooms.close();
	});

	it('says nothing about where the member is until their settings say whether to', async () => {
		const rooms = await open();
		rooms.go('chat');
		await vi.advanceTimersByTimeAsync(100_000);
		expect(presenceWrites()).toEqual([]);
		rooms.show(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(presenceWrites()).toEqual(['put']);
		rooms.close();
	});

	it('takes back where the member is when they hide, and says no more', async () => {
		const rooms = await open();
		rooms.show(true);
		await vi.advanceTimersByTimeAsync(0);
		rooms.show(false);
		await vi.advanceTimersByTimeAsync(0);
		expect(presenceWrites()).toEqual(['put', 'delete']);
		expect(fake.state.repos.get(ME)?.records.has(`${COLLECTIONS.presence}/self`)).toBe(false);
		rooms.go('polls');
		await vi.advanceTimersByTimeAsync(200_000);
		expect(presenceWrites()).toEqual(['put', 'delete']);
		rooms.close();
	});

	it('takes back what an earlier visit said, for someone hidden', async () => {
		seed(ME, make.presence('arcade', Date.now() - 60_000));
		const rooms = await open();
		rooms.show(false);
		await vi.advanceTimersByTimeAsync(0);
		expect(presenceWrites()).toEqual(['delete']);
		rooms.close();
	});

	it('asks again before each beat whether it still may say', async () => {
		let may = true;
		const rooms = await open({ mayShow: async () => may });
		rooms.show(true);
		await vi.advanceTimersByTimeAsync(0);
		may = false;
		await vi.advanceTimersByTimeAsync(200_000);
		expect(presenceWrites()).toEqual(['put']);
		rooms.close();
	});

	it('shows a stub where someone hidden wrote, and leaves them out of who is around', async () => {
		const at = Date.now() - 1000;
		seed(ADA, make.message('from ada', at - 1000));
		seed(BO, make.message('from bo', at));
		seed(ADA, make.presence('arcade', at));
		seed(BO, make.presence('chat', at));
		const rooms = await open({ sight: (did) => (did === BO ? 'block' : null) });
		const poll = make.poll('Tea?', ['Yes', 'No'], 'everyone', null, at - 2000);
		seed(ADA, poll);
		seed(BO, make.ballot(`${ADA}/${poll!.rkey}`, 0, at));
		await vi.advanceTimersByTimeAsync(20_000);
		// Their message is a stub, with nothing of what it said or who said it.
		expect(rooms.db.messages.map((m) => [m.text, m.by.name, m.veil])).toEqual([
			['from ada', expect.any(String), undefined],
			['', '', 'block']
		]);
		expect(rooms.here.map((h) => h.did)).toEqual([ADA]);
		// Their vote still counts, without when, so the notifications don't name them.
		expect(rooms.db.polls[0].votes).toEqual([{ by: BO, picks: [0] }]);
		rooms.close();
	});

	it('leaves out someone not known yet, everywhere, until they are', async () => {
		let known = false;
		seed(BO, make.message('from bo', Date.now() - 1000));
		seed(BO, make.presence('chat', Date.now() - 1000));
		const rooms = await open({ sight: (did) => (did === BO && !known ? 'wait' : null) });
		expect(texts(rooms)).toEqual([]);
		expect(rooms.here).toEqual([]);
		known = true;
		seed(BO, make.message('again'));
		await vi.advanceTimersByTimeAsync(20_000);
		expect(texts(rooms)).toEqual(['from bo', 'again']);
		rooms.close();
	});

	it('passes on each new thing with its room once it is kept, and no vote', async () => {
		const written: unknown[] = [];
		const rooms = await open({ written: (what) => void written.push(what) });
		rooms.addScore('circle', 90);
		const answer = rooms.answer('p1', 'tea');
		await vi.advanceTimersByTimeAsync(0);
		const poll = rooms.startPoll('Tea?', ['yes', 'no'], 'everyone', null, 'single');
		await vi.advanceTimersByTimeAsync(0);
		rooms.vote(poll!, [0]);
		rooms.replyToAnswer(answer!, 'or coffee', null);
		await vi.advanceTimersByTimeAsync(0);
		expect(written).toMatchObject([
			{ kind: 'other', room: 'arcade', what: 'score' },
			{ kind: 'other', room: 'icebreakers', what: 'answer' },
			{ kind: 'other', room: 'polls', what: 'poll' },
			{ kind: 'answer-reply', answer, body: 'or coffee', parent: null }
		]);
		rooms.close();
	});

	it('lists everyone who has written but the member and the group, the same list until someone new does', async () => {
		seed(BO, make.message('from bo', Date.now() - 2000));
		seed(ADA, make.message('from ada', Date.now() - 1000));
		const rooms = await open();
		rooms.say('mine');
		const first = rooms.writers;
		expect(first).toEqual([ADA, BO]);
		seed(ADA, make.message('again'));
		await vi.advanceTimersByTimeAsync(20_000);
		expect(rooms.writers).toBe(first);
		seed('did:plc:cy', make.message('new here'));
		await vi.advanceTimersByTimeAsync(20_000);
		expect(rooms.writers).toEqual([ADA, BO, 'did:plc:cy']);
		rooms.close();
	});

	describe('a status', () => {
		/** What the member's presence record says now, in their repo. */
		const said = () =>
			fake.state.repos.get(ME)?.records.get(`${COLLECTIONS.presence}/self`)?.record as
				{ place: string; status?: unknown } | undefined;

		it('goes with where the member is, and a change is said at once', async () => {
			const rooms = await open();
			rooms.show(true);
			await vi.advanceTimersByTimeAsync(0);
			expect(said()?.status).toBeUndefined();
			rooms.setStatus({ emoji: '🎧', text: 'Records', until: null });
			await vi.advanceTimersByTimeAsync(0);
			expect(presenceWrites()).toEqual(['put', 'put']);
			expect(said()?.status).toEqual({ emoji: '🎧', text: 'Records' });
			// The same again says nothing more.
			rooms.setStatus({ emoji: '🎧', text: 'Records', until: null });
			await vi.advanceTimersByTimeAsync(0);
			expect(presenceWrites()).toEqual(['put', 'put']);
			rooms.setStatus(null);
			await vi.advanceTimersByTimeAsync(0);
			expect(said()?.status).toBeUndefined();
			rooms.close();
		});

		it('shows on the member as the others read them', async () => {
			const rooms = await open();
			rooms.show(true);
			rooms.setStatus({ emoji: '🌴', text: 'Away', until: Date.now() + 60_000 });
			await vi.advanceTimersByTimeAsync(0);
			expect(rooms.here.find((h) => h.did === ME)?.status?.text).toBe('Away');
			rooms.close();
		});

		it('is said by the write already waiting, with where the member went', async () => {
			let release = () => {};
			const held = new Promise<void>((resolve) => (release = resolve));
			const rooms = await open({ mayShow: () => held.then(() => true) });
			rooms.show(true);
			rooms.setStatus({ emoji: '🍵', text: 'Tea', until: null });
			rooms.go('polls');
			await vi.advanceTimersByTimeAsync(2500);
			release();
			await vi.advanceTimersByTimeAsync(0);
			expect(presenceWrites()).toEqual(['put']);
			expect(said()).toMatchObject({ place: 'polls', status: { emoji: '🍵', text: 'Tea' } });
			rooms.close();
		});

		it('says nothing while the member is hidden', async () => {
			const rooms = await open();
			rooms.show(false);
			rooms.setStatus({ emoji: '🍵', text: 'Tea', until: null });
			await vi.advanceTimersByTimeAsync(200_000);
			expect(presenceWrites()).toEqual([]);
			rooms.close();
		});

		it('keeps saying where the member is when asking whether it may fails once', async () => {
			let fail = true;
			const rooms = await open({
				mayShow: async () => {
					if (fail) {
						fail = false;
						throw new Error('settings down');
					}
					return true;
				}
			});
			rooms.show(true);
			await vi.advanceTimersByTimeAsync(0);
			expect(presenceWrites()).toEqual([]);
			rooms.setStatus({ emoji: '🍵', text: 'Tea', until: null });
			await vi.advanceTimersByTimeAsync(0);
			expect(presenceWrites()).toEqual(['put']);
			rooms.close();
		});
	});

	it('finds who is around before their repos have been pulled whole', async () => {
		seed(ADA, make.presence('chat', Date.now() - 30_000));
		seed(ADA, make.message('from ada', Date.now() - 20_000));
		seed(BO, make.message('from bo', Date.now() - 10_000));
		const { promise, resolve } = Promise.withResolvers<void>();
		fake.state.holdPull.set(ADA, promise);
		const rooms = await open();
		expect(rooms.status).toBe('opening');
		expect(rooms.looked).toBe(true);
		expect(rooms.here.map((h) => [h.did, h.place])).toEqual([[ADA, 'chat']]);
		expect(texts(rooms)).toEqual(['from bo']);
		resolve();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.status).toBe('live');
		expect(texts(rooms)).toEqual(['from ada', 'from bo']);
		expect(rooms.here.map((h) => h.did)).toEqual([ADA]);
		rooms.close();
	});

	it('looks only in repos written to lately, and pulls those first', async () => {
		seed(ADA, make.presence('chat'));
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		clock.now = Date.now();
		seed(BO, make.presence('polls'));
		const rooms = await open();
		expect(fake.state.glances).toEqual([BO]);
		expect(fake.state.pulls).toEqual([BO, ADA]);
		expect(rooms.here.map((h) => [h.did, h.place])).toEqual([[BO, 'polls']]);
		rooms.close();
	});

	it('is still looking until who is around is known, and waits for that only so long', async () => {
		seed(ADA, make.presence('chat'));
		const held = Promise.withResolvers<void>();
		fake.state.holdPull.set(ADA, held.promise);
		fake.state.holdGlance.set(ADA, held.promise);
		const rooms = await open();
		expect(rooms.looked).toBe(false);
		expect(rooms.here).toEqual([]);
		await vi.advanceTimersByTimeAsync(4_000);
		expect(rooms.looked).toBe(true);
		expect(rooms.status).toBe('opening');
		held.resolve();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.here.map((h) => h.did)).toEqual([ADA]);
		rooms.close();
	});

	it('lets a repo pulled whole have the last word over an older glance at it', async () => {
		seed(ADA, make.presence('chat'));
		const pull = Promise.withResolvers<void>();
		const glance = Promise.withResolvers<void>();
		fake.state.holdPull.set(ADA, pull.promise);
		fake.state.holdGlance.set(ADA, glance.promise);
		const rooms = await open();
		// Ada moves before her repo is read whole, and after her presence was asked for.
		seed(ADA, make.presence('polls'));
		pull.resolve();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.here.map((h) => h.place)).toEqual(['polls']);
		glance.resolve();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.here.map((h) => h.place)).toEqual(['polls']);
		rooms.close();
	});

	it('takes nobody being there, or a server not answering, as nobody found yet', async () => {
		seed(ADA, make.message('no presence here'));
		seed(BO, make.presence('arcade'));
		fake.state.down.add(BO);
		const rooms = await open();
		expect(rooms.looked).toBe(true);
		expect(rooms.here).toEqual([]);
		expect(rooms.status).toBe('live');
		rooms.close();
	});

	it('reports a space it cannot find, and stops asking', async () => {
		fake.state.missing = true;
		const rooms = await open();
		expect(rooms.status).toBe('missing');
		fake.state.pulls = [];
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fake.state.pulls).toEqual([]);
	});
});

describe('the shelf of tapes', () => {
	const body = (name: string): TapeBody => {
		let tape = blank('3ltapeaaaaaaa', 0, name);
		tape = { ...tape, tracks: [trackOf('drums', tape, 'a'), trackOf('synth', tape, 'b')] };
		return bodyOf(tape);
	};
	const shelf = (rooms: { db: { tapes: { tape: { name: string } }[] } }) =>
		rooms.db.tapes.map((entry) => entry.tape.name);

	it('puts a tape up at once, in the member’s own repo, as theirs', async () => {
		const rooms = await open();
		const id = rooms.putTape(body('Kettle'), null);
		expect(id).toMatch(/^did:plc:me\/[a-z2-7]{13}$/);
		expect(shelf(rooms)).toEqual(['Kettle']);
		expect(rooms.db.tapes[0]).toMatchObject({ id, by: { id: 'did:plc:me' }, from: null });
		await vi.advanceTimersByTimeAsync(0);
		expect(writes()).toEqual([
			{ op: 'create', collection: COLLECTIONS.tape, rkey: id!.split('/')[1] }
		]);
		await vi.advanceTimersByTimeAsync(1000);
		expect(shelf(rooms)).toEqual(['Kettle']);
		rooms.close();
	});

	it('takes a refused tape back off the shelf, says why, and tells whoever put it up', async () => {
		const rooms = await open();
		fake.state.refuseWrites = true;
		const back = vi.fn();
		const id = rooms.putTape(body('Will not keep'), null);
		rooms.ifRefused(id!, back);
		expect(shelf(rooms)).toEqual(['Will not keep']);
		await vi.advanceTimersByTimeAsync(0);
		expect(shelf(rooms)).toEqual([]);
		expect(rooms.error).toMatch(/did not save/);
		expect(back).toHaveBeenCalledOnce();
		// A tape is not a line of chat: no words are handed back to a box.
		expect(rooms.refused).toEqual([]);
		rooms.close();
	});

	it('says that signing in again mends it, when the sign-in does not allow tapes', async () => {
		const rooms = await open();
		expect(rooms.short).toBe(false);
		fake.state.unscoped = true;
		const back = vi.fn();
		rooms.ifRefused(rooms.putTape(body('From an older sign-in'), null)!, back);
		await vi.advanceTimersByTimeAsync(0);
		expect(shelf(rooms)).toEqual([]);
		expect(back).toHaveBeenCalledOnce();
		expect(rooms.error).toMatch(/Sign in again to grant it/);
		expect(rooms.again).toBe(true);
		expect(rooms.short).toBe(true);
		// Once told, the line goes, and what it found out about the sign-in stays.
		rooms.dismiss();
		expect(rooms.again).toBe(false);
		expect(rooms.short).toBe(true);
		rooms.close();
	});

	it('offers no signing in again for a write refused for another reason', async () => {
		const rooms = await open();
		fake.state.refuseWrites = true;
		rooms.putTape(body('Will not keep'), null);
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.error).toMatch(/did not save/);
		expect(rooms.again).toBe(false);
		expect(rooms.short).toBe(false);
		rooms.close();
	});

	it('says which tape one was made from', async () => {
		const theirs = make.tape(body('Night bus'), null, Date.now() - 1000);
		seed(ADA, theirs);
		const rooms = await open();
		const made = rooms.putTape(body('Night bus, slower'), `${ADA}/${theirs!.rkey}`);
		expect(rooms.db.tapes.find((entry) => entry.id === made)?.from).toBe(`${ADA}/${theirs!.rkey}`);
		rooms.close();
	});

	it('changes a tape in place, as the same record with when it was put up', async () => {
		const rooms = await open();
		const id = rooms.putTape(body('Kettle'), null)!;
		await vi.advanceTimersByTimeAsync(1000);
		const at = rooms.db.tapes[0].at;
		await vi.advanceTimersByTimeAsync(60_000);
		clock.now = Date.now();
		expect(rooms.changeTape(id.split('/')[1], body('Kettle, on the boil'))).toBe(true);
		expect(shelf(rooms)).toEqual(['Kettle, on the boil']);
		expect(rooms.db.tapes[0]).toMatchObject({ id, at });
		expect(rooms.db.tapes[0].changed).toBeGreaterThan(at);
		await vi.advanceTimersByTimeAsync(0);
		expect(writes().map((w) => w.op)).toEqual(['create', 'put']);
		expect(new Set(writes().map((w) => w.rkey)).size).toBe(1);
		rooms.close();
	});

	it('goes back to the tape as it was when a change to it is refused', async () => {
		const rooms = await open();
		const id = rooms.putTape(body('Kettle'), null)!;
		await vi.advanceTimersByTimeAsync(1000);
		fake.state.refuseWrites = true;
		const back = vi.fn();
		rooms.changeTape(id.split('/')[1], body('Kettle, burnt'));
		rooms.ifRefused(id, back);
		expect(shelf(rooms)).toEqual(['Kettle, burnt']);
		await vi.advanceTimersByTimeAsync(0);
		expect(shelf(rooms)).toEqual(['Kettle']);
		expect(back).toHaveBeenCalledOnce();
		rooms.close();
	});

	it('does not change a tape that is not there, or is somebody else’s', async () => {
		const theirs = make.tape(body('Night bus'), null, Date.now() - 1000);
		seed(ADA, theirs);
		const rooms = await open();
		expect(rooms.changeTape(theirs!.rkey, body('Mine now'))).toBe(false);
		expect(rooms.changeTape('3laaaaaaaaaaa', body('Nothing'))).toBe(false);
		expect(shelf(rooms)).toEqual(['Night bus']);
		await vi.advanceTimersByTimeAsync(0);
		expect(writes()).toEqual([]);
		rooms.close();
	});

	it('takes a tape down', async () => {
		const rooms = await open();
		const id = rooms.putTape(body('Kettle'), null)!;
		await vi.advanceTimersByTimeAsync(1000);
		rooms.removeTape(id.split('/')[1]);
		expect(shelf(rooms)).toEqual([]);
		await vi.advanceTimersByTimeAsync(0);
		expect(writes().map((w) => w.op)).toEqual(['create', 'delete']);
		rooms.close();
	});
});

describe('writing in the rooms', () => {
	/** From here on, the member's writes wait to be let through or refused. */
	const hold = (): NonNullable<typeof fake.state.held> => (fake.state.held = []);
	/** Let what has just happened work its way through. */
	const settle = () => vi.advanceTimersByTimeAsync(0);
	/** Long enough for the rooms to have read back what was written. */
	const readBack = () => vi.advanceTimersByTimeAsync(1_000);

	/** The rooms with a poll of Ada's in them, and the member's writes held. */
	async function withPoll() {
		const poll = make.poll('Drinks?', ['Tea', 'Coffee'], 'everyone', null, Date.now() - 1000);
		seed(ADA, poll);
		const rooms = await open();
		const id = `${ADA}/${poll!.rkey}`;
		const votes = () => rooms.db.polls[0].votes.map((vote) => vote.picks[0]);
		return { rooms, id, votes, held: hold() };
	}

	/** The rooms with a drawing of three strokes on its way from the member. */
	async function withDrawing() {
		const rooms = await open();
		const held = hold();
		const stroke: Stroke = { tool: 'marker', color: 'ink', width: 4, points: [10, 10] };
		rooms.draw([stroke, stroke, stroke]);
		const strokes = () => rooms.db.drawings.map((drawing) => drawing.strokes.length);
		return { rooms, strokes, held };
	}

	it('starts the first write to a record at once, and the next once that has settled', async () => {
		const { rooms, id, votes, held } = await withPoll();
		rooms.vote(id, [0]);
		expect(held).toHaveLength(1);
		rooms.vote(id, [1]);
		await settle();
		expect(held).toHaveLength(1);
		expect(votes()).toEqual([1]);
		held[0].pass();
		await settle();
		expect(held.map((write) => write.op)).toEqual(['put', 'put']);
		expect(held[1].rkey).toBe(held[0].rkey);
		held[1].pass();
		await readBack();
		expect(votes()).toEqual([1]);
		rooms.close();
	});

	it('shows what was there before two writes to one record, when both are refused', async () => {
		const { rooms, id, votes, held } = await withPoll();
		const first = rooms.vote(id, [0]);
		rooms.vote(id, [1]);
		held[0].refuse();
		await settle();
		// The change of vote is still on its way, and nothing has been said of the first.
		expect(votes()).toEqual([1]);
		expect(rooms.sending(first!)).toBe(true);
		expect(rooms.error).toBeNull();
		held[1].refuse();
		await settle();
		expect(votes()).toEqual([]);
		expect(rooms.sending(first!)).toBe(false);
		expect(rooms.error).toMatch(/did not save/);
		rooms.close();
	});

	it('goes back to the write that was kept, when the one after it is refused', async () => {
		const { rooms, id, votes, held } = await withPoll();
		rooms.vote(id, [0]);
		rooms.vote(id, [1]);
		held[0].pass();
		await settle();
		held[1].refuse();
		await settle();
		expect(votes()).toEqual([0]);
		await readBack();
		expect(votes()).toEqual([0]);
		rooms.close();
	});

	it('goes back to what was read while a write was on its way, when it is refused', async () => {
		const { rooms, id, votes, held } = await withPoll();
		rooms.vote(id, [1]);
		// The member votes on another device as well, and that vote is read here first.
		seed(ME, make.ballot(id, 0, Date.now(), held[0].rkey));
		await vi.advanceTimersByTimeAsync(20_000);
		expect(votes()).toEqual([1]);
		held[0].refuse();
		await settle();
		expect(votes()).toEqual([0]);
		rooms.close();
	});

	it('sends only the last of the writes that wait for the same record', async () => {
		const { rooms, strokes, held } = await withDrawing();
		rooms.unstroke();
		rooms.unstroke();
		await settle();
		expect(strokes()).toEqual([1]);
		expect(held.map((write) => write.op)).toEqual(['create']);
		held[0].pass();
		await settle();
		expect(held.map((write) => write.op)).toEqual(['create', 'put']);
		held[1].pass();
		await readBack();
		expect(strokes()).toEqual([1]);
		expect(writes()).toHaveLength(2);
		rooms.close();
	});

	it('keeps a drawing with a stroke taken back while it was on its way, though that way was refused', async () => {
		const { rooms, strokes, held } = await withDrawing();
		rooms.unstroke();
		held[0].refuse();
		await settle();
		expect(strokes()).toEqual([2]);
		held[1].pass();
		await readBack();
		expect(strokes()).toEqual([2]);
		expect(rooms.error).toBeNull();
		rooms.close();
	});

	it('takes a reaction off after it has gone on, however quickly it was pressed', async () => {
		const line = make.message('hello', Date.now() - 1000);
		seed(ADA, line);
		const rooms = await open();
		const held = hold();
		const on = () => rooms.db.reactions.map((reaction) => reaction.emoji);
		rooms.react('message', `${ADA}/${line!.rkey}`, '🌱');
		expect(on()).toEqual(['🌱']);
		rooms.react('message', `${ADA}/${line!.rkey}`, '🌱');
		await settle();
		expect(on()).toEqual([]);
		expect(held.map((write) => write.op)).toEqual(['create']);
		held[0].pass();
		await settle();
		expect(held.map((write) => write.op)).toEqual(['create', 'delete']);
		held[1].pass();
		await readBack();
		expect(on()).toEqual([]);
		rooms.close();
	});

	it('brings back something whose delete was refused', async () => {
		seed(ME, make.note('mine', 0, 0, 'data-1'));
		const rooms = await open();
		const notes = () => rooms.db.notes.map((note) => note.text);
		fake.state.refuseWrites = true;
		rooms.removeNote(rooms.db.notes[0].id.split('/')[1]);
		expect(notes()).toEqual([]);
		await settle();
		expect(notes()).toEqual(['mine']);
		expect(rooms.error).toMatch(/did not save/);
		rooms.close();
	});

	it('counts a line as said when it was read back before its answer was lost', async () => {
		const written = vi.fn();
		const rooms = await open({ written });
		const held = hold();
		const id = rooms.say('hello')!;
		const line = make.message('hello')!.record;
		// Their server keeps its own copy, with its fields in an order of its own.
		fake.put(ME, COLLECTIONS.message, held[0].rkey, {
			text: 'hello',
			createdAt: line.createdAt,
			$type: line.$type
		});
		await vi.advanceTimersByTimeAsync(20_000);
		expect(rooms.sending(id)).toBe(true);
		held[0].refuse();
		await settle();
		expect(texts(rooms)).toEqual(['hello']);
		expect(rooms.sending(id)).toBe(false);
		expect(rooms.refused).toEqual([]);
		expect(rooms.error).toBeNull();
		expect(written).toHaveBeenCalledOnce();
		rooms.close();
	});

	it('leaves something deleted when it was read as gone before the answer was lost', async () => {
		seed(ME, make.note('mine', 0, 0, 'data-1'));
		const rooms = await open();
		const held = hold();
		rooms.removeNote(rooms.db.notes[0].id.split('/')[1]);
		fake.remove(ME, COLLECTIONS.note, held[0].rkey);
		await vi.advanceTimersByTimeAsync(20_000);
		held[0].refuse();
		await settle();
		expect(rooms.db.notes).toEqual([]);
		expect(rooms.error).toBeNull();
		await vi.advanceTimersByTimeAsync(20_000);
		expect(rooms.db.notes).toEqual([]);
		rooms.close();
	});

	it('leaves gone what was put up and taken down between two reads', async () => {
		seed(ME, make.message('earlier'));
		const rooms = await open();
		const held = hold();
		rooms.addNote('mine', 0, 0, 'data-1');
		held[0].pass();
		await settle();
		rooms.removeNote(rooms.db.notes[0].id.split('/')[1]);
		fake.remove(ME, COLLECTIONS.note, held[1].rkey);
		await vi.advanceTimersByTimeAsync(20_000);
		held[1].refuse();
		await settle();
		expect(rooms.db.notes).toEqual([]);
		rooms.close();
	});

	it('brings back something whose delete was refused, though its repo was read meanwhile', async () => {
		seed(ME, make.note('mine', 0, 0, 'data-1'));
		const rooms = await open();
		const held = hold();
		rooms.removeNote(rooms.db.notes[0].id.split('/')[1]);
		seed(ME, make.message('from another tab'));
		await vi.advanceTimersByTimeAsync(20_000);
		expect(texts(rooms)).toEqual(['from another tab']);
		expect(rooms.db.notes).toEqual([]);
		held[0].refuse();
		await settle();
		expect(rooms.db.notes.map((note) => note.text)).toEqual(['mine']);
		expect(rooms.error).toMatch(/did not save/);
		rooms.close();
	});

	describe('a read that began before something was saved', () => {
		/** Rooms with a note saved in them, and a read of what their server has now, which `arrive` lets in. */
		async function withOldRead() {
			seed(ME, make.message('earlier', Date.now() - 60_000));
			const rooms = await open();
			rooms.addNote('one', 0, 0, 'data-1');
			await settle();
			let arrive = () => {};
			vi.spyOn(fake.SpaceReader.prototype, 'pullRepo').mockImplementationOnce(async () => {
				const { rev, records } = fake.state.repos.get(ME)!;
				const then = [...records.values()];
				await new Promise<void>((done) => (arrive = done));
				return { type: 'snapshot', head: { rev, state: new Uint8Array() }, records: then };
			});
			await vi.advanceTimersByTimeAsync(400);
			const rkey = rooms.db.notes[0].id.split('/')[1];
			const notes = () => rooms.db.notes.map((note) => note.text);
			return { rooms, rkey, notes, arrive: () => (arrive(), settle()) };
		}

		it('does not take away something new', async () => {
			const { rooms, notes, arrive } = await withOldRead();
			rooms.addNote('two', 0, 0, 'data-1');
			await settle();
			await arrive();
			expect(notes().sort()).toEqual(['one', 'two']);
			await readBack();
			expect(notes().sort()).toEqual(['one', 'two']);
			rooms.close();
		});

		it('does not bring back what was taken down', async () => {
			const { rooms, rkey, notes, arrive } = await withOldRead();
			rooms.removeNote(rkey);
			await settle();
			await arrive();
			expect(notes()).toEqual([]);
			await vi.advanceTimersByTimeAsync(25_000);
			expect(notes()).toEqual([]);
			rooms.close();
		});

		it('is not what is gone back to when a later change is refused', async () => {
			const { rooms, rkey, notes, arrive } = await withOldRead();
			rooms.editNote(rkey, { text: 'two' });
			await settle();
			const held = hold();
			rooms.editNote(rkey, { text: 'three' });
			await arrive();
			expect(notes()).toEqual(['three']);
			held[0].refuse();
			await settle();
			expect(notes()).toEqual(['two']);
			rooms.close();
		});

		it('gives way to the next one, which may have a change from elsewhere', async () => {
			const { rooms, rkey, notes, arrive } = await withOldRead();
			rooms.editNote(rkey, { text: 'two' });
			await settle();
			await arrive();
			fake.put(ME, COLLECTIONS.note, rkey, make.note('from a phone', 0, 0, 'data-1')!.record);
			await vi.advanceTimersByTimeAsync(25_000);
			expect(notes()).toEqual(['from a phone']);
			rooms.close();
		});
	});

	it('does not take the late answer to an earlier change for the newest', async () => {
		const { rooms, id, votes, held } = await withPoll();
		const slow = Promise.withResolvers<void>();
		fake.state.holdPull.set(ADA, slow.promise);
		seed(ADA, make.message('hello'));
		rooms.vote(id, [0]);
		rooms.vote(id, [1]);
		await vi.advanceTimersByTimeAsync(30_000);
		held[1].pass();
		await settle();
		held[0].pass();
		await settle();
		slow.resolve();
		await settle();
		expect(texts(rooms)).toEqual(['hello']);
		expect(votes()).toEqual([1]);
		rooms.close();
	});

	it('counts a write as saved when only its answer was lost, and gives nothing back', async () => {
		const { rooms, id, held } = await withPoll();
		const back = vi.fn();
		rooms.ifRefused(rooms.comment(id, 'a long thought')!, back);
		held[0].lose();
		await settle();
		expect(back).not.toHaveBeenCalled();
		expect(rooms.error).toBeNull();
		await readBack();
		expect(rooms.db.comments).toHaveLength(1);

		// One the server never had is given back.
		rooms.ifRefused(rooms.comment(id, 'another')!, back);
		held[1].drop();
		await settle();
		expect(back).toHaveBeenCalledOnce();
		expect(rooms.error).toMatch(/did not save/);
		rooms.close();
	});

	it('counts a deletion as done when only its answer was lost', async () => {
		seed(ME, make.note('mine', 0, 0, 'data-1'));
		const rooms = await open();
		const held = hold();
		rooms.removeNote(rooms.db.notes[0].id.split('/')[1]);
		held[0].lose();
		await settle();
		expect(rooms.db.notes).toEqual([]);
		expect(rooms.error).toBeNull();
		rooms.close();
	});

	it('waits only so long for a write that is never answered', async () => {
		const { rooms, id, votes, held } = await withPoll();
		const vote = rooms.vote(id, [0])!;
		rooms.vote(id, [1]);
		await vi.advanceTimersByTimeAsync(4_900);
		expect(held).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(100);
		expect(held).toHaveLength(2);
		held[1].pass();
		await readBack();
		expect(votes()).toEqual([1]);
		expect(rooms.sending(vote)).toBe(false);
		// The first fails at last, and changes nothing.
		held[0].refuse();
		await settle();
		expect(votes()).toEqual([1]);
		expect(rooms.error).toBeNull();
		rooms.close();
	});

	it('sends nothing more once closed, and hands nothing back', async () => {
		const { rooms, id, held } = await withPoll();
		const back = vi.fn();
		rooms.vote(id, [0]);
		rooms.ifRefused(rooms.vote(id, [1])!, back);
		rooms.close();
		held[0].refuse();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(held).toHaveLength(1);
		const reopened = await open();
		reopened.ifRefused(reopened.vote(id, [1])!, back);
		reopened.close();
		held[1].refuse();
		await settle();
		expect(back).not.toHaveBeenCalled();
	});

	it('tells whoever wrote something that it was refused, once it has been taken back', async () => {
		const { rooms, id, held } = await withPoll();
		const back = vi.fn(() => rooms.db.comments.length);
		rooms.ifRefused(rooms.comment(id, 'a long thought')!, back);
		held[0].refuse();
		await settle();
		expect(back).toHaveBeenCalledOnce();
		expect(back).toHaveReturnedWith(0);
		rooms.ifRefused(rooms.comment(id, 'another')!, back);
		held[1].pass();
		await readBack();
		expect(back).toHaveBeenCalledOnce();
		rooms.close();
	});

	it('does not count a write as refused when a newer one has taken its place', async () => {
		const rooms = await open();
		const held = hold();
		const first = vi.fn();
		const second = vi.fn();
		const id = rooms.answer('first-computer', 'A beige one')!;
		rooms.ifRefused(id, first);
		expect(rooms.answer('first-computer', 'A grey one')).toBe(id);
		rooms.ifRefused(id, second);
		held[0].refuse();
		await settle();
		held[1].refuse();
		await settle();
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledOnce();
		expect(rooms.db.answers).toEqual([]);
		rooms.close();
	});

	it('says where the member went only once it has said where they were', async () => {
		const rooms = await open();
		const held = hold();
		rooms.show(true);
		await settle();
		rooms.go('chat');
		await vi.advanceTimersByTimeAsync(2_000);
		rooms.go('polls');
		await vi.advanceTimersByTimeAsync(2_000);
		expect(rooms.here.map((h) => h.place)).toEqual(['polls']);
		expect(presenceWrites()).toEqual(['put']);
		held[0].pass();
		await settle();
		held[1].pass();
		await settle();
		expect(presenceWrites()).toEqual(['put', 'put']);
		expect(
			fake.state.repos.get(ME)?.records.get(`${COLLECTIONS.presence}/self`)?.record
		).toMatchObject({ place: 'polls' });
		rooms.close();
	});

	it('takes back where the member is even when saying so was never answered', async () => {
		const rooms = await open();
		const held = hold();
		rooms.show(true);
		await settle();
		rooms.show(false);
		await settle();
		expect(rooms.here).toEqual([]);
		expect(presenceWrites()).toEqual(['put']);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(presenceWrites()).toEqual(['put', 'delete']);
		held[1].pass();
		rooms.close();
	});

	it('shows a label of the group’s at once, takes it back if it is refused, and passes that on', async () => {
		const line = make.message('hello', Date.now() - 1000);
		seed(ADA, line);
		const rooms = await open();
		const label = labelRecord(uriOf(ADA, COLLECTIONS.message, line!.rkey), '!hide', Date.now());
		const hiding = Promise.withResolvers<void>();
		const showing = Promise.withResolvers<void>();
		const asked: string[] = [];
		const hidden = rooms.asGroup('one', label, () => (asked.push('hide'), hiding.promise));
		expect(texts(rooms)).toEqual([]);
		const shown = rooms.asGroup('one', null, () => (asked.push('show'), showing.promise));
		await settle();
		expect(texts(rooms)).toEqual(['hello']);
		expect(asked).toEqual(['hide']);
		hiding.resolve();
		await hidden;
		await settle();
		expect(asked).toEqual(['hide', 'show']);
		showing.reject(new Error('refused'));
		await expect(shown).rejects.toThrow('refused');
		// It was hidden, and showing it again did not go through.
		expect(texts(rooms)).toEqual([]);
		rooms.close();
	});
});

describe('opening the rooms', () => {
	/** Keep someone's repo as it is now, as the last visit would have. */
	function keep(repo: string) {
		const { rev, records } = fake.state.repos.get(repo)!;
		const list = [...records.values()].map(({ collection, rkey, record, cid }) => ({
			collection,
			rkey,
			value: record,
			cid
		}));
		kept.repos.push({ repo, rev, state: new Uint8Array(), records: JSON.stringify(list) });
	}

	it('goes live without a server that never answers', async () => {
		seed(ADA, make.message('here', Date.now() - 1000));
		seed(BO, make.message('stuck', Date.now() - 2000));
		fake.state.holdPull.set(BO, new Promise(() => {}));
		const rooms = await open();
		expect(rooms.status).toBe('opening');
		expect(rooms.progress).toEqual({ done: 1, of: 2 });
		await vi.advanceTimersByTimeAsync(5_000);
		expect(rooms.status).toBe('live');
		expect(rooms.ready).toBe(true);
		expect(rooms.progress).toBeNull();
		expect(texts(rooms)).toEqual(['here']);
		// And it goes on hearing from everyone else.
		seed(ADA, make.message('still here'));
		await vi.advanceTimersByTimeAsync(20_000);
		expect(texts(rooms)).toEqual(['here', 'still here']);
		rooms.close();
	});

	it('is ready only once it is known who in them is hidden from the member', async () => {
		seed(ADA, make.message('hello', Date.now() - 1000));
		let sight: 'wait' | null = 'wait';
		const rooms = await open({ sight: () => sight });
		expect(rooms.status).toBe('live');
		expect(rooms.ready).toBe(false);
		sight = null;
		expect(rooms.ready).toBe(true);
		rooms.close();
	});

	it('stays shut while it is known of next to nobody whether they are hidden, and not with only the member’s own to show', async () => {
		const CY = 'did:plc:cy';
		const at = Date.now();
		seed(ME, make.message('mine', at - 4000));
		for (const [i, repo] of [ADA, BO, CY].entries()) {
			seed(repo, make.message(`from ${i}`, at - 3000 + i));
			seed(repo, make.presence('chat', at));
		}
		const unknown = new SvelteSet([ADA, BO, CY]);
		const rooms = await open({ sight: (did) => (unknown.has(did) ? 'wait' : null) });
		await vi.advanceTimersByTimeAsync(10_000);
		expect(rooms.status).toBe('live');
		expect(rooms.ready).toBe(false);
		// Nor does it say that nobody else is around.
		expect(rooms.looked).toBe(false);
		unknown.delete(ADA);
		expect(rooms.ready).toBe(false);
		unknown.delete(BO);
		expect(rooms.ready).toBe(true);
		expect(texts(rooms)).toEqual(['mine', 'from 0', 'from 1']);
		// Whoever is left is said to be on the way.
		expect(rooms.awaited).toBe(1);
		unknown.delete(CY);
		expect(rooms.awaited).toBe(0);
		expect(rooms.looked).toBe(true);
		rooms.close();
	});

	it('opens in the end with whatever there is, and says how many are still to come', async () => {
		seed(ME, make.message('mine', Date.now() - 1000));
		for (const repo of [ADA, BO]) seed(repo, make.message('hello'));
		const rooms = await open({ sight: (did) => (did === ME ? null : 'wait') });
		await vi.advanceTimersByTimeAsync(14_900);
		expect(rooms.ready).toBe(false);
		expect(rooms.awaited).toBe(0);
		await vi.advanceTimersByTimeAsync(100);
		expect(rooms.ready).toBe(true);
		expect(texts(rooms)).toEqual(['mine']);
		expect(rooms.awaited).toBe(2);
		rooms.close();
	});

	it('stays shut when nobody’s server but the member’s own has answered in time', async () => {
		seed(ME, make.message('mine', Date.now() - 3000));
		let answer = () => {};
		for (const repo of [ADA, BO]) {
			seed(repo, make.message(`from ${repo}`, Date.now() - 1000));
			fake.state.holdPull.set(repo, new Promise<void>((done) => (answer = chain(answer, done))));
		}
		const rooms = await open();
		await vi.advanceTimersByTimeAsync(6_000);
		expect(rooms.status).toBe('live');
		expect(rooms.ready).toBe(false);
		answer();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.ready).toBe(true);
		expect(texts(rooms)).toHaveLength(3);
		expect(rooms.awaited).toBe(0);
		rooms.close();
	});

	it('says that a server has yet to answer, until it does or it fails', async () => {
		seed(ADA, make.message('here', Date.now() - 1000));
		seed(BO, make.message('slow', Date.now() - 2000));
		fake.state.holdPull.set(BO, new Promise(() => {}));
		const rooms = await open();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(rooms.ready).toBe(true);
		expect(rooms.awaited).toBe(1);
		// Someone who first writes later on is not what the opening is waiting for.
		seed('did:plc:cy', make.message('new here'));
		fake.state.holdPull.set('did:plc:cy', new Promise(() => {}));
		await vi.advanceTimersByTimeAsync(20_000);
		expect(rooms.awaited).toBe(1);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(rooms.awaited).toBe(0);
		rooms.close();
	});

	/** What the host has of someone's repo, as its own server has it. */
	const listed = (repo: string) =>
		[...fake.state.repos.get(repo)!.records.values()].map(({ collection, rkey, record, cid }) => ({
			repo,
			collection,
			rkey,
			value: record,
			cid: String(cid)
		}));

	it('opens on what the group’s host has, on a first visit, before the members’ own servers answer', async () => {
		seed(ADA, make.message('from ada', Date.now() - 2000));
		seed(BO, make.message('from bo', Date.now() - 1000));
		seed(BO, make.presence('polls', Date.now() - 1000));
		whole.list = [...listed(ADA), ...listed(BO)];
		let answer = () => {};
		for (const repo of [ADA, BO]) {
			fake.state.holdPull.set(repo, new Promise<void>((done) => (answer = chain(answer, done))));
			fake.state.holdGlance.set(repo, new Promise(() => {}));
		}
		const rooms = await open();
		expect(rooms.ready).toBe(true);
		expect(rooms.catchingUp).toBe(true);
		expect(texts(rooms)).toEqual(['from ada', 'from bo']);
		// Who is around came with it, so nobody is looked for any longer.
		expect(rooms.looked).toBe(true);
		expect(rooms.here.map((h) => h.did)).toContain(BO);
		answer();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.status).toBe('live');
		expect(texts(rooms)).toEqual(['from ada', 'from bo']);
		rooms.close();
	});

	it('opens the chat on its newest lines, and a room that counts once it has all of its own', async () => {
		seed(ADA, make.message('old line', Date.now() - 9000));
		seed(ADA, make.score('circle', 90));
		whole.older = listed(ADA);
		seed(BO, make.message('new line', Date.now() - 1000));
		whole.list = listed(BO);
		whole.short = [COLLECTIONS.message, COLLECTIONS.score];
		for (const repo of [ADA, BO]) fake.state.holdPull.set(repo, new Promise(() => {}));
		const rooms = await open();
		expect(texts(rooms)).toEqual(['new line']);
		expect(rooms.readyFor('chat')).toBe(true);
		expect(rooms.readyFor('polls')).toBe(true);
		expect(rooms.readyFor('arcade')).toBe(false);
		// How far it has got goes on being said, for whoever is waiting at the Arcade.
		expect(rooms.progress).toEqual({ done: 0, of: 2 });
		// The Arcade opens with the end of its list in it, and not a moment before that shows.
		const show = vi.spyOn(Opening.prototype, 'show');
		whole.more();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.readyFor('arcade')).toBe(true);
		expect(show).toHaveBeenCalledOnce();
		expect(rooms.db.scores).toHaveLength(1);
		expect(texts(rooms)).toEqual(['old line', 'new line']);
		rooms.close();
	});

	it('says who is only partly in a room that opened without all of its lists, and not in one that needs none', async () => {
		const CY = 'did:plc:cy';
		for (const repo of [BO, CY]) seed(repo, make.message('hello', Date.now() - 1000));
		seed(ADA, make.score('circle', 90));
		whole.list = listed(ADA);
		whole.older = [];
		whole.short = [COLLECTIONS.score];
		fake.state.holdPull.set(ADA, new Promise(() => {}));
		const rooms = await open();
		expect(rooms.readyFor('arcade')).toBe(false);
		expect(rooms.awaitedIn('arcade')).toBe(0);
		// Her server is given up on for this round, and the Arcade opens with what there is.
		await vi.advanceTimersByTimeAsync(5_000);
		expect(rooms.status).toBe('live');
		expect(rooms.readyFor('arcade')).toBe(true);
		expect(rooms.awaitedIn('arcade')).toBe(1);
		expect(rooms.awaitedIn('chat')).toBe(0);
		whole.more();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.awaitedIn('arcade')).toBe(0);
		rooms.close();
	});

	it('does not keep a room shut for the end of a list any longer than the rooms may be', async () => {
		// Enough that asking each of their servers takes longer than that.
		const many = Array.from({ length: LANES * 4 }, (_, i) => `did:plc:many${i}`);
		for (const repo of many) {
			seed(repo, make.score('circle', 90));
			fake.state.holdPull.set(repo, new Promise(() => {}));
		}
		whole.list = many.flatMap(listed);
		whole.short = [COLLECTIONS.score];
		const rooms = await open();
		await vi.advanceTimersByTimeAsync(14_900);
		expect(rooms.status).toBe('opening');
		expect(rooms.readyFor('chat')).toBe(true);
		expect(rooms.readyFor('arcade')).toBe(false);
		await vi.advanceTimersByTimeAsync(200);
		expect(rooms.status).toBe('opening');
		expect(rooms.readyFor('arcade')).toBe(true);
		expect(rooms.awaitedIn('arcade')).toBe(many.length);
		rooms.close();
	});

	it('opens every room once each server has been read or tried, whatever the host still has to say', async () => {
		seed(ADA, make.score('circle', 90));
		whole.list = listed(ADA);
		whole.short = [COLLECTIONS.score];
		const rooms = await open();
		expect(rooms.status).toBe('live');
		expect(rooms.readyFor('arcade')).toBe(true);
		rooms.close();
	});

	it('says who has written before any of it is read, so that their blocks can be', async () => {
		seed(ADA, make.message('from ada'));
		seed(ME, make.message('mine'));
		fake.state.holdPull.set(ADA, new Promise(() => {}));
		const rooms = await open();
		expect(rooms.writers).toEqual([]);
		expect(rooms.expected).toEqual([ADA]);
		rooms.close();
	});

	it('does not ask the host for the whole of it with a copy to open on', async () => {
		seed(ADA, make.message('from ada'));
		const { rev } = fake.state.repos.get(ADA)!;
		kept.repos = [{ repo: ADA, rev, state: new Uint8Array(), records: '[]' }];
		const rooms = await open();
		expect(whole.asked).toBe(0);
		rooms.close();
	});

	it('opens on what was kept from the last visit, then catches up with only what has changed', async () => {
		seed(ADA, make.message('before', Date.now() - 3000));
		seed(BO, make.message('unchanged', Date.now() - 2000));
		keep(ADA);
		keep(BO);
		await vi.advanceTimersByTimeAsync(10);
		seed(ADA, make.message('since', Date.now() - 1000));
		let answer = () => {};
		fake.state.holdPull.set(ADA, new Promise((done) => (answer = done)));
		const rooms = await open();
		expect(rooms.status).toBe('opening');
		expect(rooms.ready).toBe(true);
		expect(rooms.catchingUp).toBe(true);
		expect(texts(rooms)).toEqual(['before', 'unchanged']);
		// Who is around is not known from the last visit.
		expect(rooms.looked).toBe(false);
		answer();
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.catchingUp).toBe(false);
		expect(rooms.looked).toBe(true);
		expect(texts(rooms)).toEqual(['before', 'unchanged', 'since']);
		expect(fake.state.pulls).toEqual([ADA]);
		// Someone read before is looked for by the pull, not by a read of its own.
		expect(fake.state.glances).toEqual([]);
		rooms.close();
	});

	it('checks what was kept as it checks what is read', async () => {
		seed(ADA, make.message('fine', Date.now() - 1000));
		const type = COLLECTIONS.message;
		fake.put(ADA, type, 'bad', { $type: type, text: 7, createdAt: 'yesterday' });
		keep(ADA);
		const rooms = await open();
		expect(texts(rooms)).toEqual(['fine']);
		rooms.close();
	});

	it('keeps nothing for someone the rooms are shut to', async () => {
		seed(ADA, make.message('before', Date.now() - 3000));
		keep(ADA);
		fake.state.missing = true;
		const rooms = await open();
		expect(rooms.status).toBe('missing');
		expect(kept.dropped).toBe(1);
	});
});
