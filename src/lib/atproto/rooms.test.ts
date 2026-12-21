import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import { COLLECTIONS } from './config.ts';
import { make, type Write } from './records.ts';

/**
 * The shared rooms against a pretend space: the space library is swapped for
 * a fake that serves a writer set and repos from memory, so the polling,
 * pulling and writing can be checked without a network.
 */

const fake = vi.hoisted(() => {
	type Stored = { collection: string; rkey: string; record: unknown; cid: string };
	type Repo = { rev: number; records: Map<string, Stored> };
	const state = {
		repos: new Map<string, Repo>(),
		/** The writer set: each repo's latest update, by space revision. */
		writers: new Map<string, { spaceRev: string; repoRev: string }>(),
		spaceRev: 0,
		pulls: [] as string[],
		down: new Set<string>(),
		missing: false,
		refuseWrites: false,
		writes: [] as { op: string; collection: string; rkey: string }[]
	};
	const rev = (n: number) => String(n).padStart(10, '0');

	function touch(repo: string) {
		const r = state.repos.get(repo)!;
		r.rev++;
		state.spaceRev++;
		state.writers.set(repo, { spaceRev: rev(state.spaceRev), repoRev: rev(r.rev) });
	}

	function put(repo: string, collection: string, rkey: string, record: unknown) {
		if (!state.repos.has(repo)) state.repos.set(repo, { rev: 0, records: new Map() });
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
			for (const [repo, w] of state.writers) {
				if (options.cursor && w.spaceRev <= options.cursor) continue;
				yield { $type: 'com.atproto.space.defs#repoWrite', repo, ...w };
			}
		}
		async pullRepo({ repo }: { repo: string }) {
			state.pulls.push(repo);
			if (state.down.has(repo)) throw new Error('server down');
			const r = state.repos.get(repo)!;
			return {
				type: 'snapshot',
				head: { rev: rev(r.rev), state: new Uint8Array() },
				records: [...r.records.values()]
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

const ME = 'did:plc:me';
const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';

const session = {
	did: ME,
	fetchHandler: vi.fn()
} as unknown as OAuthSession;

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
	vi.stubGlobal('document', {
		visibilityState: 'visible',
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	});
	const s = fake.state;
	s.repos.clear();
	s.writers.clear();
	s.spaceRev = 0;
	s.pulls = [];
	s.down.clear();
	s.missing = false;
	s.refuseWrites = false;
	s.writes = [];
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
		rooms.close();
	});

	it('upvotes, and takes the upvote back', async () => {
		seed(ADA, make.experiment('Toy', '', 'https://example.com/', Date.now() - 1000));
		const rooms = await open();
		const experiment = rooms.db.experiments[0].id;
		rooms.toggleVote(experiment);
		expect(rooms.db.experiments[0].votes).toEqual([ME]);
		await vi.advanceTimersByTimeAsync(1000);
		rooms.toggleVote(experiment);
		expect(rooms.db.experiments[0].votes).toEqual([]);
		await vi.advanceTimersByTimeAsync(1000);
		expect(writes().map((w) => w.op)).toEqual(['create', 'delete']);
		expect(rooms.db.experiments[0].votes).toEqual([]);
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
		rooms.go('forum');
		await vi.advanceTimersByTimeAsync(200_000);
		expect(presenceWrites()).toEqual(['put', 'delete']);
		rooms.close();
	});

	it('takes back what an earlier visit said, for someone hidden', async () => {
		seed(ME, make.presence('lab', Date.now() - 60_000));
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
		seed(ADA, make.presence('lab', at));
		seed(BO, make.presence('chat', at));
		seed(ADA, make.experiment('Toy', '', 'https://example.com/', at));
		const rooms = await open({ sight: (did) => (did === BO ? 'block' : null) });
		const toy = rooms.db.experiments[0].id;
		seed(BO, make.vote(toy, at));
		await vi.advanceTimersByTimeAsync(20_000);
		// Their message is a stub, with nothing of what it said or who said it.
		expect(rooms.db.messages.map((m) => [m.text, m.by.name, m.veil])).toEqual([
			['from ada', expect.any(String), undefined],
			['', '', 'block']
		]);
		expect(rooms.here.map((h) => h.did)).toEqual([ADA]);
		// Their upvote still counts, without their name for the notifications.
		expect(rooms.db.experiments[0].votes).toEqual([BO]);
		expect(rooms.db.experiments[0].voted).toEqual([]);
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

	it('reports a space it cannot find, and stops asking', async () => {
		fake.state.missing = true;
		const rooms = await open();
		expect(rooms.status).toBe('missing');
		fake.state.pulls = [];
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fake.state.pulls).toEqual([]);
	});
});
