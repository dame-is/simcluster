import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCid } from '@atproto/lex-data';
import { SpaceCopy, type Copied } from './copy.ts';
import { keyOf } from './addresses.ts';
import { forgetSaved, keepFor, readRepos, writeRepos } from './saved.ts';
import { tid } from './tid.ts';

/**
 * A copy of a space, against a pretend one: a host with a list of writers,
 * and each member's server with their repo, any of which can be slow, down
 * or gone. The browser's storage is an IndexedDB in memory.
 */

const ME = 'did:plc:me';
const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const CY = 'did:plc:cy';
const SPACE = 'at:space/test';
const NOTE = 'net.simcluster.test';

/** Three real CIDs, since the copy reads them back as such. */
const CIDS = [
	'bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a',
	'bafyreigbtj4x7ip5legnfznufuopl4sg4knzc2cof6duas4b3q2fy6swua',
	'bafyreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
];

type Stored = { collection: string; rkey: string; record: unknown; cid: unknown };
type Asked = { repo: string; head?: { rev: string }; known: string[] };

/** The pretend space. */
class Host {
	repos = new Map<string, { rev: string; records: Map<string, Stored>; at: Map<string, string> }>();
	writers_ = new Map<string, { spaceRev: string; repoRev: string }>();
	gone = new Map<string, string>();
	asked: Asked[] = [];
	lists: (string | undefined)[] = [];
	/** Servers that don't answer until told to. */
	hold = new Map<string, Promise<void>>();
	down = new Set<string>();
	hostHangs = false;
	hostDown = false;

	put(repo: string, rkey: string, record: unknown, cid = CIDS[0]) {
		const r = this.repos.get(repo) ?? { rev: '', records: new Map(), at: new Map() };
		this.repos.set(repo, r);
		r.rev = tid();
		r.records.set(rkey, { collection: NOTE, rkey, record, cid: parseCid(cid) });
		r.at.set(rkey, r.rev);
		this.writers_.set(repo, { repoRev: r.rev, spaceRev: tid() });
	}
	delete(repo: string, rkey: string) {
		const r = this.repos.get(repo)!;
		r.rev = tid();
		r.records.delete(rkey);
		r.at.set(rkey, r.rev);
		this.writers_.set(repo, { repoRev: r.rev, spaceRev: tid() });
	}
	/** Put out of the space: said once, and not in the list from then on. */
	remove(repo: string) {
		this.writers_.delete(repo);
		this.gone.set(repo, tid());
	}
	async *writers({ cursor }: { cursor?: string } = {}) {
		this.lists.push(cursor);
		if (this.hostHangs) await new Promise(() => {});
		if (this.hostDown) throw new Error('host down');
		for (const [repo, w] of this.writers_)
			if (!cursor || w.spaceRev > cursor)
				yield { $type: 'com.atproto.space.defs#repoWrite', repo, ...w };
		for (const [repo, spaceRev] of this.gone)
			if (cursor && spaceRev > cursor)
				yield { $type: 'com.atproto.space.defs#repoRemoved', repo, spaceRev, repoRev: '' };
	}
	async pullRepo({
		repo,
		head,
		lookup
	}: {
		repo: string;
		head?: { rev: string };
		lookup: (collection: string, rkey: string) => unknown;
	}) {
		const r = this.repos.get(repo)!;
		const known = [...r.at.keys()].filter((rkey) => String(lookup(NOTE, rkey) ?? ''));
		this.asked.push({ repo, head: head && { rev: head.rev }, known });
		await this.hold.get(repo);
		if (this.down.has(repo)) throw new Error('server down');
		const next = { rev: r.rev, state: new Uint8Array([7]) };
		if (!head) return { type: 'snapshot', head: next, records: [...r.records.values()] };
		const changes = [...r.at].filter(([, rev]) => rev > head.rev);
		return {
			type: 'changes',
			head: next,
			changes: changes.map(([rkey]) => {
				const now = r.records.get(rkey);
				return { collection: NOTE, rkey, cid: now?.cid ?? null, record: now?.record, prev: null };
			})
		};
	}
}

const local = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (key: string) => local.get(key) ?? null,
	setItem: (key: string, value: string) => void local.set(key, value),
	removeItem: (key: string) => void local.delete(key)
});

/** Let the storage finish: it runs on its own, whatever the clock says. */
async function settle() {
	for (let i = 0; i < 30; i++) await new Promise((done) => setImmediate(done));
}

let host: Host;
const open = () => {
	const changed: string[] = [];
	const copy = new SpaceCopy(host as never, {
		space: SPACE,
		did: ME,
		name: 'Test',
		changed: (repo) => changed.push(repo)
	});
	return { copy, changed };
};
const says = (copy: SpaceCopy) =>
	[...copy.recs.values()].map((rec) => (rec.value as { text: string }).text).sort();
const note = (text: string) => ({ $type: NOTE, text });

beforeEach(async () => {
	vi.useFakeTimers({
		toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']
	});
	vi.setSystemTime(new Date('2026-12-21T12:00:00Z'));
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	host = new Host();
	keepFor(ME);
	await settle();
});

afterEach(async () => {
	forgetSaved();
	await settle();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('a round', () => {
	it('pulls everyone who has written, those written to last first, and then only who has since', async () => {
		host.put(ADA, 'a', note('one'));
		await vi.advanceTimersByTimeAsync(5);
		host.put(BO, 'b', note('two'));
		const { copy, changed } = open();
		const order: string[] = [];
		const tried: string[] = [];
		await copy.round({
			listed: (repos) => order.push(...repos.map((r) => r.repo)),
			tried: (repo) => tried.push(repo)
		});
		expect(order).toEqual([BO, ADA]);
		expect(tried).toEqual([BO, ADA]);
		expect(changed).toEqual([BO, ADA]);
		expect(says(copy)).toEqual(['one', 'two']);

		host.put(ADA, 'c', note('three'));
		host.delete(ADA, 'a');
		host.asked = [];
		await copy.round();
		expect(host.asked.map((a) => a.repo)).toEqual([ADA]);
		expect(host.asked[0].head).toBeDefined();
		expect(says(copy)).toEqual(['three', 'two']);
	});

	it('goes on without a server that does not answer, and takes what it sends when it does', async () => {
		let answer = () => {};
		host.hold.set(ADA, new Promise((done) => (answer = done)));
		host.put(ADA, 'a', note('late'));
		host.put(BO, 'b', note('here'));
		const { copy } = open();
		let over = false;
		void copy.round().then(() => (over = true));
		await vi.advanceTimersByTimeAsync(4_000);
		expect(says(copy)).toEqual(['here']);
		expect(over).toBe(false);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(over).toBe(true);

		// Not asked a second time while the first is still out.
		await copy.round();
		expect(host.asked.filter((a) => a.repo === ADA)).toHaveLength(1);
		answer();
		await vi.advanceTimersByTimeAsync(0);
		expect(says(copy)).toEqual(['here', 'late']);
	});

	it('gives up on a server that never answers, and asks it again less and less often', async () => {
		host.hold.set(ADA, new Promise(() => {}));
		host.put(ADA, 'a', note('never'));
		host.put(BO, 'b', note('here'));
		const { copy } = open();
		const asks = () => host.asked.filter(({ repo }) => repo === ADA).length;
		void copy.round();
		await vi.advanceTimersByTimeAsync(45_000);
		host.hold.clear();
		host.down.add(ADA);
		// Failed once: the next round asks again. Twice: not for half a minute, and then a minute.
		await copy.round();
		expect(asks()).toBe(2);
		await copy.round();
		expect(asks()).toBe(2);
		await vi.advanceTimersByTimeAsync(30_000);
		await copy.round();
		expect(asks()).toBe(3);
		await vi.advanceTimersByTimeAsync(30_000);
		await copy.round();
		expect(asks()).toBe(3);
		// Written to again, it is worth asking at once.
		host.down.clear();
		host.put(ADA, 'a', note('back'));
		await copy.round();
		expect(says(copy)).toEqual(['back', 'here']);
	});

	it('fails when people have written and none of it can be read, rather than seeming empty', async () => {
		host.put(ADA, 'a', note('one'));
		host.down.add(ADA);
		const { copy } = open();
		await expect(copy.round()).rejects.toThrow('No member’s server could be read');
		host.down.clear();
		await copy.round();
		expect(says(copy)).toEqual(['one']);
	});

	it('fails when the host does not say who has written, rather than waiting for ever', async () => {
		host.hostHangs = true;
		const { copy } = open();
		const round = copy.round();
		const failed = expect(round).rejects.toThrow('Took too long');
		await vi.advanceTimersByTimeAsync(20_000);
		await failed;
	});

	it('pulls again a repo that was written to while it was being read', async () => {
		let answer = () => {};
		host.put(ADA, 'a', note('one'));
		const { copy } = open();
		await copy.round();
		host.put(ADA, 'b', note('two'));
		host.hold.set(ADA, new Promise((done) => (answer = done)));
		void copy.round();
		await vi.advanceTimersByTimeAsync(5_000);
		const old = host.repos.get(ADA)!.rev;
		host.put(ADA, 'c', note('three'));
		// Its server answers with the repo as it was when asked.
		const { rev, records, at } = host.repos.get(ADA)!;
		host.repos.set(ADA, {
			rev: old,
			records: new Map([...records].filter(([rkey]) => rkey !== 'c')),
			at: new Map([...at].filter(([rkey]) => rkey !== 'c'))
		});
		await copy.round();
		answer();
		await vi.advanceTimersByTimeAsync(0);
		host.repos.set(ADA, { rev, records, at });
		await copy.round();
		expect(says(copy)).toEqual(['one', 'three', 'two']);
	});

	it('lets go of a repo put out of the space, though it is on its way', async () => {
		let answer = () => {};
		host.put(ADA, 'a', note('one'));
		host.put(BO, 'b', note('two'));
		const { copy } = open();
		await copy.round();
		host.put(ADA, 'a', note('changed'));
		host.hold.set(ADA, new Promise((done) => (answer = done)));
		void copy.round();
		await vi.advanceTimersByTimeAsync(5_000);
		host.remove(ADA);
		await copy.round();
		answer();
		await vi.advanceTimersByTimeAsync(0);
		expect(says(copy)).toEqual(['two']);
	});
});

describe('between visits', () => {
	/** A visit that reads everything, keeps it, and ends. */
	async function visit() {
		const { copy } = open();
		await copy.restore();
		await copy.round();
		void copy.keep();
		await settle();
		copy.close();
	}

	it('opens on what was kept, and pulls only what has changed since', async () => {
		host.put(ADA, 'a', note('one'), CIDS[1]);
		host.put(BO, 'b', note('two'));
		host.put(CY, 'c', note('three'));
		await visit();
		host.put(ADA, 'd', note('four'));
		host.remove(CY);
		host.asked = [];

		const { copy } = open();
		expect(await copy.restore()).toBe(true);
		expect(says(copy)).toEqual(['one', 'three', 'two']);
		expect(copy.recs.get(keyOf(ADA, NOTE, 'a'))?.cid).toBe(CIDS[1]);
		await copy.round();
		// The whole list is asked for, so that whoever has gone since is missed from it.
		expect(host.lists.at(-1)).toBeUndefined();
		expect(host.asked).toEqual([{ repo: ADA, head: { rev: expect.any(String) }, known: ['a'] }]);
		expect(says(copy)).toEqual(['four', 'one', 'two']);

		// And the next visit starts from there.
		void copy.keep();
		await settle();
		expect((await readRepos(ME, SPACE)).repos.map((r) => r.repo).sort()).toEqual([ADA, BO]);
	});

	it('asks the host who has written while what was kept is brought back, and asks once', async () => {
		host.put(ADA, 'a', note('one'));
		host.put(BO, 'b', note('two'));
		await visit();
		host.put(ADA, 'c', note('three'));
		host.remove(BO);
		host.asked = [];
		host.lists = [];

		const { copy } = open();
		copy.ask();
		// A second ask, before the first has been taken up, is the same one.
		copy.ask();
		await settle();
		expect(host.lists).toEqual([undefined]);
		// The answer came before anything was brought back, and nothing was done with it.
		expect(host.asked).toEqual([]);
		expect(await copy.restore()).toBe(true);
		expect(says(copy)).toEqual(['one', 'two']);

		await copy.round();
		expect(host.lists).toEqual([undefined]);
		// What was kept is caught up from, and whoever has gone since is missed from the list.
		expect(host.asked).toEqual([{ repo: ADA, head: { rev: expect.any(String) }, known: ['a'] }]);
		expect(says(copy)).toEqual(['one', 'three']);

		// The round after asks for itself, and only for what has changed since.
		await copy.round();
		expect(host.lists).toEqual([undefined, expect.any(String)]);
	});

	it('leaves a host that failed when asked ahead to the round, and the next asks again', async () => {
		host.put(ADA, 'a', note('one'));
		await visit();
		host.lists = [];

		const { copy } = open();
		host.hostDown = true;
		copy.ask();
		await settle();
		await copy.restore();
		await expect(copy.round()).rejects.toThrow('host down');
		expect(says(copy)).toEqual(['one']);

		host.hostDown = false;
		await copy.round();
		expect(host.lists).toEqual([undefined, undefined]);
	});

	it('asks nothing ahead once a round has asked, or once it is closed', async () => {
		host.put(ADA, 'a', note('one'));
		const { copy } = open();
		await copy.round();
		copy.ask();
		await settle();
		expect(host.lists).toEqual([undefined]);

		const { copy: shut } = open();
		shut.close();
		shut.ask();
		await settle();
		expect(host.lists).toEqual([undefined]);
	});

	it('keeps pictures and other links as they were', async () => {
		const blob = { $type: 'blob', ref: parseCid(CIDS[2]), mimeType: 'image/png', size: 3 };
		host.put(ADA, 'a', { ...note('one'), blob });
		await visit();
		const { copy } = open();
		await copy.restore();
		const value = copy.recs.get(keyOf(ADA, NOTE, 'a'))!.value as { blob: typeof blob };
		expect(String(value.blob.ref)).toBe(CIDS[2]);
		expect(value.blob.ref.code).toBe(blob.ref.code);
	});

	it('does not show a first visit that ended partway, but goes on from it', async () => {
		host.put(ADA, 'a', note('one'));
		host.put(BO, 'b', note('two'));
		host.hold.set(BO, new Promise(() => {}));
		const first = open().copy;
		void first.round();
		await vi.advanceTimersByTimeAsync(0);
		void first.keep();
		await settle();
		first.close();

		host.hold.clear();
		host.asked = [];
		const { copy } = open();
		expect(await copy.restore()).toBe(false);
		await copy.round();
		expect(host.asked.map((a) => a.repo)).toEqual([BO]);
		expect(says(copy)).toEqual(['one', 'two']);
	});

	it('nor when the host has said what is in it: its word is not kept, so the next visit asks again', async () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		host.put(ME, 'm', note('mine'));
		for (const repo of [ADA, BO, CY]) {
			host.put(repo, 'a', note('late'));
			host.hold.set(repo, new Promise(() => {}));
		}
		const first = open().copy;
		await first.lay(
			async (_, got) =>
				got(
					[ADA, BO, CY].map((repo) => ({
						repo,
						collection: NOTE,
						rkey: 'a',
						value: note('from the host'),
						cid: CIDS[0]
					})),
					new Set()
				),
			() => {}
		);
		void first.round();
		await vi.advanceTimersByTimeAsync(5_000);
		expect([ADA, BO, CY].some((repo) => first.unread(repo))).toBe(false);
		void first.keep();
		await settle();
		first.close();
		expect(await open().copy.restore()).toBe(false);
	});

	it('knows whose things are here only in part, while the host has older ones to send', async () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		host.put(ME, 'm', note('mine'));
		host.put(ADA, 'a', note('late'));
		host.hold.set(ADA, new Promise(() => {}));
		const { copy } = open();
		void copy.round();
		await settle();
		const some = [{ repo: ADA, collection: NOTE, rkey: 'a', value: note('late'), cid: CIDS[0] }];
		let rest = () => {};
		const laying = copy.lay(
			async (_, got) => {
				got(some, new Set([NOTE]));
				await new Promise<void>((done) => (rest = done));
				got([], new Set());
			},
			() => {}
		);
		await settle();
		expect([ME, ADA].map((repo) => copy.unread(repo))).toEqual([false, false]);
		expect([ME, ADA].map((repo) => copy.partly(repo))).toEqual([false, true]);
		rest();
		await laying;
		expect(copy.partly(ADA)).toBe(false);
		copy.close();
	});

	it('does not take a round that hardly anyone’s server answered for the whole space', async () => {
		host.put(ME, 'm', note('mine'));
		for (const repo of [ADA, BO, CY]) {
			host.put(repo, 'a', note('late'));
			host.hold.set(repo, new Promise(() => {}));
		}
		const first = open().copy;
		void first.round();
		await vi.advanceTimersByTimeAsync(5_000);
		expect([ME, ADA, BO, CY].map((repo) => first.unread(repo))).toEqual([false, true, true, true]);
		void first.keep();
		await settle();
		// So what the host has of it is still wanted, and stands in for them when it comes.
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const list = [ADA, BO, CY].map((repo) => ({
			repo,
			collection: NOTE,
			rkey: 'a',
			value: note('from the host'),
			cid: CIDS[0]
		}));
		const laid = vi.fn();
		await first.lay(async (_, got) => got(list, new Set()), laid);
		expect(laid).toHaveBeenCalledOnce();
		expect(first.unread(ADA)).toBe(false);
		first.close();
		// And the next visit does not open on one person's things.
		expect(await open().copy.restore()).toBe(false);
	});

	it('keeps what servers hold, not what was laid over it', async () => {
		host.put(ME, 'a', note('saved'));
		const { copy } = open();
		await copy.round();
		const rec = { repo: ME, collection: NOTE, rkey: 'b', value: note('on its way'), cid: '' };
		copy.recs.set(keyOf(ME, NOTE, 'b'), rec);
		void copy.keep();
		await settle();
		const next = open().copy;
		await next.restore();
		expect(says(next)).toEqual(['saved']);
	});

	it('says what a repo’s server sent for a record, whatever has been laid over it', async () => {
		host.put(ADA, '1', note('one'));
		const { copy } = open();
		const key = keyOf(ADA, NOTE, '1');
		expect(copy.read(key)).toBeUndefined();
		await copy.round();
		copy.recs.delete(key);
		expect(copy.read(key)).toMatchObject({ value: note('one'), cid: CIDS[0] });
		host.delete(ADA, '1');
		await copy.round();
		expect(copy.read(key)).toBeNull();
		copy.close();
	});

	it('pulls whole again what does not read back', async () => {
		host.put(ADA, 'a', note('one'));
		await visit();
		const [row] = (await readRepos(ME, SPACE)).repos;
		await writeRepos(ME, SPACE, { put: [{ ...row, records: '{' }], gone: [], whole: true });
		host.asked = [];
		const { copy } = open();
		expect(await copy.restore()).toBe(false);
		await copy.round();
		expect(host.asked[0].head).toBeUndefined();
		expect(says(copy)).toEqual(['one']);
	});

	it('keeps nothing once dropped, or once they have signed out', async () => {
		host.put(ADA, 'a', note('one'));
		await visit();
		open().copy.drop();
		await settle();
		expect((await readRepos(ME, SPACE)).repos).toEqual([]);

		const { copy } = open();
		await copy.round();
		forgetSaved();
		void copy.keep();
		await settle();
		keepFor(ME);
		await settle();
		expect((await readRepos(ME, SPACE)).repos).toEqual([]);
	});

	it('keeps what it has read by itself: at once the first time, and a little while after a round from then on', async () => {
		const kept = async () => (await readRepos(ME, SPACE)).repos.map((r) => r.repo).sort();
		host.put(ADA, 'a', note('one'));
		const { copy } = open();
		await copy.round();
		await settle();
		expect(await kept()).toEqual([ADA]);
		host.put(BO, 'b', note('two'));
		await copy.round();
		await settle();
		expect(await kept()).toEqual([ADA]);
		await vi.advanceTimersByTimeAsync(10_000);
		await settle();
		expect(await kept()).toEqual([ADA, BO]);
		copy.close();
	});
});

describe('what the group’s host has of the whole space', () => {
	const from = (repo: string, rkey: string, text: string, cid = CIDS[0]) => ({
		repo,
		collection: NOTE,
		rkey,
		value: note(text),
		cid
	});

	/** Lay what the host has, in one piece, and say whether there was anything to show. */
	async function lay(copy: SpaceCopy, list: Copied[] | Error) {
		const laid = vi.fn();
		await copy.lay(async (_, got) => {
			if (list instanceof Error) throw list;
			got(list, new Set());
		}, laid);
		return laid.mock.calls.length > 0;
	}

	beforeEach(() => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
	});

	it('is there to show before any member’s server has answered, and gives way to each as it does', async () => {
		let answer = () => {};
		host.put(ADA, 'a', note('one'));
		host.put(BO, 'b', note('two, edited'), CIDS[1]);
		host.hold.set(ADA, new Promise((done) => (answer = done)));
		host.hold.set(BO, host.hold.get(ADA)!);
		const { copy, changed } = open();
		const round = copy.round();
		expect(await lay(copy, [from(ADA, 'a', 'one'), from(BO, 'b', 'two')])).toBe(true);
		expect(says(copy)).toEqual(['one', 'two']);
		answer();
		await round;
		// What turned out to differ is news at once, and the rest is said together at the end.
		expect(changed).toEqual([BO, ADA]);
		expect(says(copy)).toEqual(['one', 'two, edited']);
	});

	it('does not go over what has been read, or bring back someone put out of the space', async () => {
		host.put(ADA, 'a', note('read'));
		host.put(BO, 'b', note('slow'));
		host.hold.set(BO, new Promise(() => {}));
		const { copy } = open();
		void copy.round();
		await vi.advanceTimersByTimeAsync(0);
		await lay(copy, [from(ADA, 'a', 'old'), from(BO, 'b', 'slow'), from(CY, 'c', 'gone')]);
		expect(says(copy)).toEqual(['read', 'slow']);
	});

	it('is not taken at its word: what a server sent shows, whatever CID the host gave', async () => {
		host.put(ADA, 'a', note('as signed'));
		host.put(BO, 'b', note('two'));
		const { copy, changed } = open();
		await lay(copy, [from(ADA, 'a', 'made up'), from(BO, 'b', 'two')]);
		await copy.round();
		expect(says(copy)).toEqual(['as signed', 'two']);
		expect(changed).toHaveLength(1);
	});

	it('goes when the host’s list of writers leaves them out', async () => {
		host.put(ADA, 'a', note('one'));
		const { copy } = open();
		await lay(copy, [from(ADA, 'a', 'one'), from(CY, 'c', 'gone')]);
		expect(says(copy)).toEqual(['gone', 'one']);
		await copy.round();
		expect(says(copy)).toEqual(['one']);
	});

	it('stands in for a server that is down, and is not kept as if that had said it', async () => {
		host.put(ADA, 'a', note('one'));
		host.put(BO, 'b', note('two'));
		host.down.add(BO);
		const { copy } = open();
		await lay(copy, [from(ADA, 'a', 'one'), from(BO, 'b', 'two')]);
		await copy.round();
		expect(says(copy)).toEqual(['one', 'two']);
		await settle();
		expect((await readRepos(ME, SPACE)).repos.map((r) => r.repo)).toEqual([ADA]);
	});

	it('is let go of once everyone’s own server has been read, or if it can’t be had', async () => {
		host.put(ADA, 'a', note('one'));
		const { copy } = open();
		let stopped = false;
		const laid = vi.fn();
		const late = copy.lay(
			(signal, got) =>
				new Promise<void>((_, fail) =>
					signal.addEventListener('abort', () => {
						stopped = true;
						got([from(BO, 'b', 'late')], new Set());
						fail(signal.reason);
					})
				),
			laid
		);
		await copy.round();
		await late;
		expect(laid).not.toHaveBeenCalled();
		expect(stopped).toBe(true);
		expect(await lay(copy, [from(BO, 'b', 'late')])).toBe(false);
		expect(says(copy)).toEqual(['one']);
		expect(console.warn).not.toHaveBeenCalled();

		const other = open().copy;
		await other.lay(async () => {}, laid);
		expect(laid).not.toHaveBeenCalled();
		expect(await lay(other, new Error('no such method'))).toBe(false);
		expect(console.warn).toHaveBeenCalledOnce();
	});

	it('shows the newest first and the older as it comes, and says what there is more of', async () => {
		host.put(ADA, 'a', note('one'));
		host.hold.set(ADA, new Promise(() => {}));
		const { copy } = open();
		void copy.round();
		const seen: unknown[] = [];
		let older = () => {};
		const laying = copy.lay(
			async (_, got) => {
				got([from(ADA, 'b', 'new')], new Set([NOTE]));
				await new Promise<void>((done) => (older = done));
				got([from(ADA, 'a', 'old')], new Set());
			},
			(short) => seen.push([says(copy), [...short]])
		);
		await vi.advanceTimersByTimeAsync(0);
		older();
		await laying;
		expect(seen).toEqual([
			[['new'], [NOTE]],
			[['new', 'old'], []]
		]);
	});

	it('keeps what has come when the rest can’t be had', async () => {
		const { copy } = open();
		await copy.lay(async (_, got) => {
			got([from(ADA, 'b', 'new')], new Set([NOTE]));
			throw new Error('no answer');
		}, vi.fn());
		expect(says(copy)).toEqual(['new']);
		expect(console.warn).toHaveBeenCalledOnce();
	});

	it('still comes after the others have been read, for someone whose own server did not answer', async () => {
		host.put(ADA, 'a', note('one'));
		host.put(BO, 'b', note('two'));
		host.down.add(BO);
		const { copy } = open();
		let answer = () => {};
		const laid = vi.fn();
		const laying = copy.lay(async (_, got) => {
			await new Promise<void>((done) => (answer = done));
			got([from(ADA, 'a', 'old'), from(BO, 'b', 'two')], new Set());
		}, laid);
		await copy.round();
		expect(says(copy)).toEqual(['one']);
		answer();
		await laying;
		expect(laid).toHaveBeenCalledOnce();
		expect(says(copy)).toEqual(['one', 'two']);
	});
});
