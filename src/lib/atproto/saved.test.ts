import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	dropSpace,
	emptySaved,
	forgetSaved,
	keepFor,
	readRepos,
	readThing,
	tidySaved,
	TOO_OLD_MS,
	writeRepos,
	writeThing
} from './saved.ts';

/** What the browser keeps of the rooms, against an IndexedDB in memory: whose it is, and that it goes when it should. */

const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const ROOMS = 'at:space/rooms';
const PHOTOS = 'at:space/photos';
const MARK = 'simcluster:saved';

const local = new Map<string, string>();
/** Something for another tab to do just after this one has next looked at the mark. */
let meanwhile: (() => void) | null = null;
vi.stubGlobal('localStorage', {
	getItem: (key: string) => {
		const value = local.get(key) ?? null;
		const act = meanwhile;
		meanwhile = null;
		act?.();
		return value;
	},
	setItem: (key: string, value: string) => void local.set(key, value),
	removeItem: (key: string) => void local.delete(key)
});

/** Long enough for whatever was started to be done. */
const settle = () => new Promise((done) => setTimeout(done, 20));

const repo = (name: string) => ({
	repo: `did:plc:${name}`,
	rev: '3k',
	state: new Uint8Array([1, 2]),
	records: '[]'
});
const put = (...names: string[]) => ({ put: names.map(repo), gone: [], whole: true });
const names = async (did: string, space = ROOMS) =>
	(await readRepos(did, space)).repos.map((row) => row.repo.slice(8)).sort();

beforeEach(async () => {
	keepFor('did:plc:nobody');
	await settle();
	forgetSaved();
	await settle();
	expect(local.has(MARK)).toBe(false);
});

describe('what the browser keeps', () => {
	it('gives back what was kept, to the person it was kept for and nobody else', async () => {
		keepFor(ADA);
		await settle();
		expect(await writeRepos(ADA, ROOMS, put('x', 'y'))).toBe(true);
		await writeRepos(ADA, PHOTOS, put('z'));
		await writeThing(ADA, 'people', { v: 1 });
		const kept = await readRepos(ADA, ROOMS);
		expect(kept.whole).toBe(true);
		expect(kept.repos.map((row) => row.rev)).toEqual(['3k', '3k']);
		expect([...kept.repos[0].state]).toEqual([1, 2]);
		expect(await names(ADA)).toEqual(['x', 'y']);
		expect(await names(ADA, PHOTOS)).toEqual(['z']);
		expect(await readThing(ADA, 'people')).toEqual({ v: 1 });
		expect(await names(BO)).toEqual([]);
		expect(await readThing(BO, 'people')).toBeNull();
		expect(await writeRepos(BO, ROOMS, put('w'))).toBe(false);
	});

	it('drops the repos that are gone, and says when not every one had been read', async () => {
		keepFor(ADA);
		await settle();
		await writeRepos(ADA, ROOMS, { ...put('x', 'y'), whole: false });
		expect((await readRepos(ADA, ROOMS)).whole).toBe(false);
		await writeRepos(ADA, ROOMS, { put: [], gone: ['did:plc:x'], whole: true });
		expect(await names(ADA)).toEqual(['y']);
		expect((await readRepos(ADA, ROOMS)).whole).toBe(true);
	});

	it('clears everything on signing out, and keeps nothing written after', async () => {
		keepFor(ADA);
		await settle();
		await writeRepos(ADA, ROOMS, put('x'));
		await writeThing(ADA, 'people', { v: 1 });
		forgetSaved();
		// A write still on its way as they sign out.
		expect(await writeRepos(ADA, ROOMS, put('y'))).toBe(false);
		await settle();
		expect(local.has(MARK)).toBe(false);
		// The same person again: they start with nothing.
		keepFor(ADA);
		await settle();
		expect(await names(ADA)).toEqual([]);
		expect(await readThing(ADA, 'people')).toBeNull();
	});

	it('hands nothing on to the next person to sign in, even one after the other', async () => {
		keepFor(ADA);
		await settle();
		await writeRepos(ADA, ROOMS, put('x'));
		forgetSaved();
		keepFor(BO);
		await settle();
		expect(local.get(MARK)).toBe(BO);
		expect(await names(BO)).toEqual([]);
		await writeRepos(BO, ROOMS, put('y'));
		expect(await names(BO)).toEqual(['y']);
	});

	it('does not trust what it finds with no name on it', async () => {
		keepFor(ADA);
		await settle();
		await writeRepos(ADA, ROOMS, put('x'));
		local.clear();
		keepFor(BO);
		await settle();
		expect(await names(BO)).toEqual([]);
	});

	it('does a clearing still owed, or for someone not signed in here now, as the site opens', async () => {
		for (const owed of ['clear', BO]) {
			keepFor(ADA);
			await settle();
			await writeRepos(ADA, ROOMS, put('x'));
			local.set(MARK, owed);
			tidySaved(ADA);
			await settle();
			expect(local.has(MARK), owed).toBe(false);
			local.set(MARK, ADA);
			expect(await names(ADA), owed).toEqual([]);
			local.delete(MARK);
		}
	});

	it('leaves it alone as the site opens for the person it belongs to', async () => {
		keepFor(ADA);
		await settle();
		await writeRepos(ADA, ROOMS, put('x'));
		tidySaved(ADA);
		keepFor(ADA);
		await settle();
		expect(await names(ADA)).toEqual(['x']);
	});

	it('empties for someone no longer a member, and drops one space by itself', async () => {
		keepFor(ADA);
		await settle();
		await writeRepos(ADA, ROOMS, put('x'));
		await writeRepos(ADA, PHOTOS, put('z'));
		await dropSpace(ADA, PHOTOS);
		expect(await names(ADA, PHOTOS)).toEqual([]);
		expect(await names(ADA)).toEqual(['x']);
		emptySaved(BO);
		await settle();
		expect(await names(ADA)).toEqual(['x']);
		emptySaved(ADA);
		await settle();
		expect(await names(ADA)).toEqual([]);
		expect(local.get(MARK)).toBe(ADA);
	});

	it('does not give back what was kept too long ago', async () => {
		keepFor(ADA);
		await settle();
		const now = Date.now();
		await writeRepos(ADA, ROOMS, put('x'), now - TOO_OLD_MS - 1);
		await writeThing(ADA, 'people', { v: 1 }, now - TOO_OLD_MS - 1);
		expect(await names(ADA)).toEqual([]);
		expect(await readThing(ADA, 'people')).toBeNull();
	});

	it('goes when they sign out in another tab as it is being written', async () => {
		keepFor(ADA);
		await settle();
		// This tab has seen that it is still theirs, and the other clears it before the write lands.
		meanwhile = () => local.delete(MARK);
		await writeRepos(ADA, ROOMS, put('x'));
		expect(meanwhile).toBeNull();
		await settle();
		local.set(MARK, ADA);
		expect(await names(ADA)).toEqual([]);
	});
});
