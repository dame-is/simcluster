import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composer, slotOf } from './composer.svelte.ts';

class MemoryStorage {
	#items = new Map<string, string>();
	getItem(key: string) {
		return this.#items.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.#items.set(key, String(value));
	}
	removeItem(key: string) {
		this.#items.delete(key);
	}
}

const REOPEN = 'simcluster:compose';
const picture = { blob: new Blob(['png']), alt: 'A poem', width: 1600, height: 1200 };

beforeEach(() => {
	vi.stubGlobal('sessionStorage', new MemoryStorage());
	composer.hide();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('slotOf', () => {
	it('keeps a share’s draft apart from every other draft, under its own key', () => {
		expect(slotOf({ kind: 'new' })).toBe('new');
		expect(slotOf({ kind: 'reply', uri: 'at://did:plc:ada/app.bsky.feed.post/3l' })).toBe(
			'reply at://did:plc:ada/app.bsky.feed.post/3l'
		);
		expect(slotOf({ kind: 'share', key: 'poem did:plc:ada/3lpoem', text: 'Moss' })).toBe(
			'share poem did:plc:ada/3lpoem'
		);
	});
});

describe('a share', () => {
	it('opens the composer on the words and the picture it starts with', () => {
		composer.share('poem did:plc:ada/3lpoem', 'Moss', picture);
		expect(composer.open).toBe(true);
		expect(composer.intent).toEqual({
			kind: 'share',
			key: 'poem did:plc:ada/3lpoem',
			text: 'Moss',
			picture
		});
	});

	it('comes back after allowing posting without its picture, which is in its draft by then', () => {
		composer.share('poem did:plc:ada/3lpoem', 'Moss', picture);
		composer.comeBackTo();
		expect(JSON.parse(sessionStorage.getItem(REOPEN)!)).toEqual({
			kind: 'share',
			key: 'poem did:plc:ada/3lpoem',
			text: 'Moss'
		});
		composer.hide();
		composer.resume();
		expect(composer.open).toBe(true);
		expect(composer.intent).toEqual({
			kind: 'share',
			key: 'poem did:plc:ada/3lpoem',
			text: 'Moss'
		});
		expect(sessionStorage.getItem(REOPEN)).toBeNull();
	});

	it('does not open on what this tab cannot have written', () => {
		for (const raw of [
			JSON.stringify({ kind: 'share', key: 'x'.repeat(301), text: 'Moss' }),
			JSON.stringify({ kind: 'share', key: 'poem a', text: 'x'.repeat(3001) }),
			JSON.stringify({ kind: 'share', key: 3, text: 'Moss' }),
			JSON.stringify({ kind: 'reply', uri: 'https://example.org' }),
			'not json'
		]) {
			sessionStorage.setItem(REOPEN, raw);
			composer.resume();
			expect(composer.open).toBe(false);
		}
	});
});
