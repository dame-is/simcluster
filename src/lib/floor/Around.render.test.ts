import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { Person } from '#lib/data/presence.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import Around from './Around.svelte';

/**
 * Who is around, as Home's button and as the one in a phone's dock, before
 * and after it is known who is around. Rendered here there is no window, so
 * the sheet is drawn as a wide window's: without the minimap at its head.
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
const drawn = (dock: boolean) =>
	render(Around, { props: { people: PEOPLE, onperson: () => {}, dock } }).body;
/** The button, without the sheet it opens. */
const button = (body: string) => body.slice(0, body.indexOf('</button>'));

afterEach(() => {
	store.shared = null;
});

describe('Around', () => {
	it('says how many are around in words on Home', () => {
		rooms(true);
		const body = drawn(false);
		expect(button(body)).not.toContain('data-dock');
		expect(button(body)).toMatch(/3[\s\S]*around/);
		expect(button(body)).toContain('class="chevron');
		expect(body).toContain('Around now');
	});

	it('is the dot and the number alone in a dock, with the word for a screen reader', () => {
		rooms(true);
		const body = drawn(true);
		const key = button(body);
		expect(key).toContain('data-dock');
		expect(key).toContain('class="live');
		expect(key).toMatch(/class="n mono[^"]*">[\s\S]*3/);
		expect(key).toMatch(/class="sr-only[^"]*">around\. See who, and where/);
		expect(key).not.toContain('class="chevron');
	});

	it('says how many are around at the head of the sheet a dock opens', () => {
		rooms(true);
		const body = drawn(true);
		const head = body.slice(body.indexOf('<h3'), body.indexOf('</h3>'));
		expect(head).toContain('class="live');
		expect(head).toMatch(/3[\s\S]*around/);
		expect(body).not.toContain('Around now');
	});

	it('lists everyone but you, with where they are', () => {
		rooms(true);
		const body = drawn(true);
		expect(body).toContain('Person 1');
		expect(body).toContain('Person 2');
		expect(body.match(/class="row/g)).toHaveLength(2);
		expect(body).toContain('Feed');
	});

	it('gives no number until it is known who is around, and says it is looking', () => {
		rooms(false);
		const body = drawn(true);
		const key = button(body);
		expect(key).toContain('data-looking');
		expect(key).not.toContain('class="n mono');
		expect(key).toContain('Looking for who is around');
		expect(body).toContain('Looking around…');
	});
});
