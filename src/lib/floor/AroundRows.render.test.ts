import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { Person } from '#lib/data/presence.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import AroundRows from './AroundRows.svelte';

/**
 * The rows of who else is around: one each with where they are, folded past
 * six, and what stands there when nobody else is around or it is not yet
 * known who is.
 */

const person = (n: number, over: Partial<Person> = {}): Person => ({
	key: `did:plc:${n}`,
	did: `did:plc:${n}`,
	name: `Person ${n}`,
	place: 'feed',
	ink: 1,
	you: false,
	status: null,
	...over
});
const YOU = person(0, { key: 'you', you: true, place: 'chat' });
const others = (n: number) => Array.from({ length: n }, (_, i) => person(i + 1));

/** The rooms, as far as this reads them: whether it is known who is around. */
function rooms(looked: boolean) {
	store.shared = { looked, did: 'did:plc:0', here: [] } as unknown as typeof store.shared;
}
const drawn = (people: Person[], all = false) =>
	render(AroundRows, { props: { people, onperson: () => {}, all } }).body;
const rows = (body: string) => body.match(/class="row[ "]/g)?.length ?? 0;

afterEach(() => {
	store.shared = null;
});

describe('AroundRows', () => {
	it('has a row for everyone but you, saying where they are', () => {
		rooms(true);
		const body = drawn([
			YOU,
			person(1),
			person(2, { place: 'floor' }),
			person(3, { place: 'listening' })
		]);
		expect(rows(body)).toBe(3);
		expect(body).not.toContain('Person 0');
		expect(body).toContain('Feed');
		expect(body).toContain('between rooms');
		expect(body).toContain('Listening room');
	});

	it('shows six others whole: folding one away would save nothing', () => {
		rooms(true);
		const body = drawn([YOU, ...others(6)]);
		expect(rows(body)).toBe(6);
		expect(body).not.toContain('class="more');
	});

	it('shows five of seven and folds the rest into a pile that says how many', () => {
		rooms(true);
		const body = drawn([YOU, ...others(7)]);
		expect(rows(body)).toBe(5);
		expect(body).toContain('class="more');
		expect(body).toContain('2 more');
		expect(body).toMatch(/class="more[^"]*"[^>]*aria-expanded="false"/);
	});

	it('shows them all once the rest is unfolded', () => {
		rooms(true);
		const body = drawn([YOU, ...others(7)], true);
		expect(rows(body)).toBe(7);
		expect(body).toContain('Show fewer');
	});

	it('says so when nobody else is around', () => {
		rooms(true);
		const body = drawn([YOU]);
		expect(rows(body)).toBe(0);
		expect(body).toContain('Nobody else is around right now.');
	});

	it('stands bones where the others will be until it is known who is around, and does not say nobody is', () => {
		rooms(false);
		const body = drawn([YOU]);
		expect(body).toContain('class="waiting');
		expect(body).toContain('Looking for who else is around');
		expect(body).not.toContain('Nobody else is around');
	});
});
