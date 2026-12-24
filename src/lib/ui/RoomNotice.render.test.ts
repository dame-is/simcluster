import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import { store } from '#lib/data/store.svelte.ts';
import RoomNotice from './RoomNotice.svelte';

/**
 * The line under a room's name when a write did not save. The rooms are
 * stood in for: all the line reads of them is what went wrong and whether
 * signing in again mends it (src/lib/atproto/rooms.svelte.ts).
 */

const rooms = (error: string | null, again = false) =>
	({ error, again, dismiss: () => {} }) as unknown as typeof store.shared;

afterEach(() => {
	store.shared = null;
});

describe('RoomNotice', () => {
	it('says nothing while nothing has gone wrong', () => {
		store.shared = rooms(null);
		expect(render(RoomNotice).body).not.toContain('role="alert"');
	});

	it('says what went wrong, with a button to put the line away', () => {
		store.shared = rooms('That did not save. Try again in a moment.');
		const { body } = render(RoomNotice);
		expect(body).toContain('That did not save. Try again in a moment.');
		expect(body).toMatch(/<button[^>]*>\s*OK\s*<\/button>/);
		expect(body).not.toContain('Sign in again');
	});

	it('offers signing in again where the sign-in does not allow the write', () => {
		store.shared = rooms(
			'Your sign-in does not allow writing here yet. Sign in again to grant it.',
			true
		);
		const { body } = render(RoomNotice);
		expect(body).toMatch(/<button[^>]*type="button"[^>]*>\s*Sign in again\s*<\/button>/);
		expect(body).toMatch(/<button[^>]*>\s*OK\s*<\/button>/);
	});
});
