import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import { clock } from '#lib/data/clock.svelte.ts';
import { COLLECTIONS } from './config.ts';
import { Opening } from './opening.svelte.ts';
import { make, type Write } from './records.ts';

/**
 * The shared rooms against a pretend space: the space library is swapped for
 * a fake that serves a writer set and repos from memory, so the polling,
 * pulling and writing can be checked without a network.
 */

const fake = vi.hoisted(() => {
	type Stored = { collection: string; rkey: string; record: unknown; cid: string };
	type Repo = { rev: string; records: Map<string, Stored> };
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
		missing: false,
		/** The group's host turns the asking away, as it does past its limit. */
		busy: false,
		refuseWrites: false,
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

	class SpaceClient extends SpaceReader {
		did = 'did:plc:me';
		async createRecord(record: { $type: string }, rkey: string) {
			state.writes.push({ op: 'create', collection: record.$type, rkey });
			if (state.refuseWrites) throw refusal('InvalidRequest', 400);
			put('did:plc:me', record.$type, rkey, record);
			return {};
		}
		async putRecord(record: { $type: string }, rkey: string) {
			state.writes.push({ op: 'put', collection: record.$type, rkey });
			if (state.refuseWrites) throw refusal('InvalidRequest', 400);
			put('did:plc:me', record.$type, rkey, record);
			return {};
		}
		async deleteRecord(collection: string, rkey: string) {
			state.writes.push({ op: 'delete', collection, rkey });
			if (state.refuseWrites) throw refusal('InvalidRequest', 400);
			remove('did:plc:me', collection, rkey);
			return {};
		}
	}

	return { state, put, SpaceReader, SpaceClient };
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
	s.missing = false;
	s.busy = false;
	s.refuseWrites = false;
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
		expect(rooms.refused).toMatchObject({ text: 'will not save', channel: 'chat' });
		rooms.close();
	});

	it('says a line in a room’s channel, and hands a refused one back to that channel', async () => {
		const rooms = await open();
		rooms.say('in the polls', 'polls');
		expect(rooms.db.messages.map((m) => [m.text, m.channel])).toEqual([['in the polls', 'polls']]);
		fake.state.refuseWrites = true;
		rooms.say('also the polls', 'polls');
		await vi.advanceTimersByTimeAsync(0);
		expect(rooms.refused).toMatchObject({ text: 'also the polls', channel: 'polls' });
		expect(rooms.takeRefused()).toBe('also the polls');
		expect(rooms.refused).toBeNull();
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
		expect(rooms.refused).toMatchObject({
			text: 'coffee, actually',
			channel: 'chat',
			parent: first
		});
		rooms.close();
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
