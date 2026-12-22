import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { Person } from '#lib/data/presence.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { FLUSH } from './minimap.ts';
import Whereabouts from './Whereabouts.svelte';

/**
 * Who is around and where, as it heads the sheet a phone's dock opens: how
 * many, the minimap drawn out to its sides, everyone else by name, and you.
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
const PEOPLE = [person(0, { key: 'you', you: true, place: 'chat' }), person(1), person(2)];

/** The rooms, as far as this reads them: whether it is known who is around. */
function rooms(looked: boolean) {
	store.shared = { looked, did: 'did:plc:0', here: [] } as unknown as typeof store.shared;
}
const drawn = () => render(Whereabouts, { props: { people: PEOPLE, onperson: () => {} } }).body;

afterEach(() => {
	store.shared = null;
});

describe('Whereabouts', () => {
	it('is headed by how many are around', () => {
		rooms(true);
		const body = drawn();
		const head = body.slice(body.indexOf('<h3'), body.indexOf('</h3>'));
		expect(head).toContain('class="live');
		expect(head).toMatch(/3[\s\S]*around/);
	});

	it('draws the minimap out to its sides, so its rooms end where the rows’ boxes do', () => {
		rooms(true);
		const body = drawn();
		expect(body).toContain('data-flush');
		expect(body).toContain(`viewBox="${FLUSH.x} ${FLUSH.y} ${FLUSH.w} ${FLUSH.h}"`);
	});

	it('lists everyone else by name with where they are, and you in a row of your own', () => {
		rooms(true);
		const body = drawn();
		expect(body.match(/class="row[ "]/g)).toHaveLength(2);
		expect(body).toContain('Person 1');
		expect(body).toContain('Feed');
		expect(body).toMatch(/<strong[^>]*>You<\/strong>/);
	});

	it('says it is looking until it is known who is around', () => {
		rooms(false);
		const body = drawn();
		const head = body.slice(body.indexOf('<h3'), body.indexOf('</h3>'));
		expect(head).toContain('data-looking');
		expect(head).toContain('Looking around…');
		expect(body).toContain('Looking for who else is around');
	});
});
