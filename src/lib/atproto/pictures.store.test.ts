import { afterEach, describe, expect, it, vi } from 'vitest';
import { Pictures } from './pictures.svelte.ts';

/**
 * The pictures a space keeps in memory (./pictures.svelte.ts), against a
 * pretend server: what is fetched and when, what is kept once off screen, and
 * what is never shown.
 */

const ADA = 'did:plc:ada';
const settle = async () => {
	for (let i = 0; i < 10; i++) await new Promise((done) => setTimeout(done, 0));
};

/** A holder whose fetches wait until a test lets them through. */
function holder() {
	const asked: string[] = [];
	const waiting = new Map<string, { pass: () => void; fail: () => void }>();
	const pictures = new Pictures(
		(repo, cid) =>
			new Promise<Uint8Array>((done, fail) => {
				asked.push(cid);
				waiting.set(cid, {
					pass: () => done(new Uint8Array([1, 2, 3])),
					fail: () => fail(new Error('no'))
				});
			}),
		'Test'
	);
	return { pictures, asked, waiting };
}

afterEach(() => vi.restoreAllMocks());

describe('Pictures', () => {
	it('fetches a picture once, however many hold it, and shows it from memory', async () => {
		const { pictures, asked, waiting } = holder();
		const a = pictures.hold(ADA, 'one', 'image/jpeg');
		const b = pictures.hold(ADA, 'one', 'image/jpeg');
		expect(a).toBe(b);
		expect(asked).toEqual(['one']);
		expect(a.url).toBeNull();
		waiting.get('one')!.pass();
		await settle();
		expect(a.url).toMatch(/^blob:/);
		expect(a.failed).toBe(false);
		pictures.close();
	});

	it('fetches three at a time, and the rest as those finish', async () => {
		const { pictures, asked, waiting } = holder();
		for (const cid of ['a', 'b', 'c', 'd', 'e']) pictures.hold(ADA, cid, 'image/png');
		expect(asked).toEqual(['a', 'b', 'c']);
		waiting.get('a')!.pass();
		await settle();
		expect(asked).toEqual(['a', 'b', 'c', 'd']);
		pictures.close();
	});

	it('does not fetch one let go of before its turn came', async () => {
		const { pictures, asked, waiting } = holder();
		for (const cid of ['a', 'b', 'c', 'd']) pictures.hold(ADA, cid, 'image/png');
		pictures.release(ADA, 'd');
		for (const cid of ['a', 'b', 'c']) waiting.get(cid)!.pass();
		await settle();
		expect(asked).toEqual(['a', 'b', 'c']);
		pictures.close();
	});

	it('says one could not be fetched, and tries again once it is wanted afresh', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { pictures, asked, waiting } = holder();
		const picture = pictures.hold(ADA, 'one', 'image/jpeg');
		waiting.get('one')!.fail();
		await settle();
		expect(picture.failed).toBe(true);
		// Still held: not asked for again.
		pictures.hold(ADA, 'one', 'image/jpeg');
		expect(asked).toEqual(['one']);
		pictures.release(ADA, 'one');
		pictures.release(ADA, 'one');
		pictures.hold(ADA, 'one', 'image/jpeg');
		expect(asked).toEqual(['one', 'one']);
		pictures.close();
	});

	it('never shows a type that isn’t one of the pictures it lets through', async () => {
		const { pictures, waiting } = holder();
		const svg = pictures.hold(ADA, 'drawn', 'image/svg+xml');
		waiting.get('drawn')!.pass();
		await settle();
		expect(svg.url).toBeNull();
		expect(svg.failed).toBe(true);
		pictures.close();
	});

	it('keeps a picture just uploaded, so holding it fetches nothing', () => {
		const { pictures, asked } = holder();
		pictures.keep(ADA, 'mine', new Blob(['abc'], { type: 'image/jpeg' }));
		const picture = pictures.hold(ADA, 'mine', 'image/jpeg');
		expect(picture.url).toMatch(/^blob:/);
		expect(asked).toEqual([]);
		pictures.close();
	});

	it('lets every picture go when the space closes, and fetches no more', async () => {
		const { pictures, asked, waiting } = holder();
		const picture = pictures.hold(ADA, 'one', 'image/jpeg');
		pictures.close();
		waiting.get('one')!.pass();
		await settle();
		expect(picture.url).toBeNull();
		pictures.hold(ADA, 'two', 'image/jpeg');
		pictures.keep(ADA, 'three', new Blob(['abc']));
		expect(asked).toEqual(['one']);
		expect(pictures.hold(ADA, 'three', 'image/jpeg').url).toBeNull();
	});
});
