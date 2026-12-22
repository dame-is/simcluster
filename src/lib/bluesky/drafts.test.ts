import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredDraft } from './drafts.ts';

/**
 * Drafts in the browser (./drafts.ts): which are kept, and that one comes
 * back whole. IndexedDB is stood in for by a map, with only what they use.
 */

type Row = { key: string; did: string };
let rows: Map<string, Row>;

const done = <T>(result: T) => {
	const request = { result, onsuccess: null as (() => void) | null };
	queueMicrotask(() => request.onsuccess?.());
	return request;
};

const store = {
	get: (key: string) => done(rows.get(key)),
	put: (row: Row) => done(void rows.set(row.key, structuredClone(row))),
	delete: (key: string) => done(void rows.delete(key)),
	index: () => ({ getAll: (did: string) => done([...rows.values()].filter((r) => r.did === did)) })
};

vi.stubGlobal('indexedDB', {
	open: () =>
		done({
			transaction() {
				const tx = { objectStore: () => store, oncomplete: null as (() => void) | null };
				setTimeout(() => tx.oncomplete?.());
				return tx;
			}
		})
});

const { keepDraft, readDraft, worthKeeping } = await import('./drafts.ts');

const ME = 'did:plc:me';
const draft = (text: string, extra: Partial<StoredDraft> = {}): StoredDraft => ({
	posts: [{ text, pictures: [], labels: [], dismissed: [] }],
	lang: 'en',
	quoting: true,
	...extra
});

beforeEach(() => void (rows = new Map()));

describe('keeping a draft', () => {
	it('brings it back with the keys it was sent under', async () => {
		await keepDraft(ME, 'new', draft('hello', { rkeys: ['3lzzzzzzzzz2a'] }));
		await keepDraft(ME, 'reply at://x', draft('a reply'));
		expect(await readDraft(ME, 'new')).toEqual(draft('hello', { rkeys: ['3lzzzzzzzzz2a'] }));
	});

	it('opens one kept without keys', async () => {
		rows.set(`${ME} new`, { key: `${ME} new`, did: ME, ...draft('from before') });
		expect(await readDraft(ME, 'new')).toEqual(draft('from before'));
	});

	it('empties the slot when nothing is left in it', async () => {
		await keepDraft(ME, 'new', draft('hello'));
		await keepDraft(ME, 'new', draft(' '));
		expect(await readDraft(ME, 'new')).toBeNull();
	});
});

describe('worthKeeping', () => {
	it('keeps words, pictures, and keys that may have a post under them', () => {
		const picture = { blob: new Blob(['x']), alt: '', width: 1, height: 1 };
		const pictured = { text: '', pictures: [picture], labels: [], dismissed: [] };
		expect(worthKeeping(draft('hello'))).toBe(true);
		expect(worthKeeping(draft('', { posts: [pictured] }))).toBe(true);
		expect(worthKeeping(draft('', { rkeys: ['3lzzzzzzzzz2a'] }))).toBe(true);
		expect(worthKeeping(draft('  ', { rkeys: [] }))).toBe(false);
	});

	it('keeps an edit only when it changes the words or a description', () => {
		const opened = { raw: 'as posted', dids: new Map(), alts: ['a moth'] };
		const edit = (text: string, alt: string) =>
			draft('', {
				posts: [
					{
						text,
						pictures: [{ blob: null, alt, width: 0, height: 0 }],
						labels: [],
						dismissed: []
					}
				]
			});
		expect(worthKeeping(edit('as posted', 'a moth'), opened)).toBe(false);
		expect(worthKeeping(edit('as edited', 'a moth'), opened)).toBe(true);
		expect(worthKeeping(edit('as posted', 'two moths'), opened)).toBe(true);
	});
});
