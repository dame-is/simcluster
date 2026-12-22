import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { store } from '#lib/data/store.svelte.ts';
import type { Poll } from '#lib/data/types.ts';
import { unsent } from '#lib/forum/unsent.svelte.ts';
import PollCard from './PollCard.svelte';

/** A poll as drawn for a member: the answers they have marked and not sent stay with it. */

const me = { id: 'did:plc:me', name: 'Me' };
const poll = (id: string, votes: Poll['votes'] = []): Poll => ({
	id,
	question: 'Which first?',
	options: ['Tea', 'Coffee', 'Water'],
	method: 'ranked',
	results: 'voters',
	closes: null,
	by: { id: 'did:plc:ada', name: 'Ada' },
	at: 0,
	votes
});
const drawn = (it: Poll) => render(PollCard, { props: { poll: it, big: true } }).body;
const pressed = (body: string) => body.match(/aria-pressed="true"/g)?.length ?? 0;

beforeEach(() => {
	vi.spyOn(store, 'me', 'get').mockReturnValue(me);
	unsent.marks.set('p1', [2, 0]);
});
afterEach(() => {
	vi.restoreAllMocks();
	unsent.forget();
});

it('shows what was marked in it before, in order, and nothing of another poll’s', () => {
	const body = drawn(poll('p1'));
	expect(pressed(body)).toBe(2);
	expect(body).toMatch(/Water.*\(your 1st choice\)/s);
	expect(body).toMatch(/Tea.*\(your 2nd choice\)/s);
	expect(pressed(drawn(poll('p2')))).toBe(0);
});

it('goes on with a vote that was being changed', () => {
	const votes = [{ by: me.id, picks: [1] }];
	expect(drawn(poll('p1', votes))).toContain('Save your vote');
	expect(drawn(poll('p2', votes))).toContain('Change your vote');
});
