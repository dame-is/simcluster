import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { Person } from '#lib/data/presence.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { display } from '#lib/ui/screen.svelte.ts';
import Around from './Around.svelte';

/**
 * Who is around, as Home's button in a wide window and on a phone and as
 * the one in a phone's dock, before and after it is known who is around.
 * Rendered here there is no window, so the phone's is asked for by hand.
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
const drawn = (props: { dock?: boolean; open?: boolean } = {}) =>
	render(Around, { props: { people: PEOPLE, onperson: () => {}, ...props } }).body;
/** The button, without any list it opens. */
const button = (body: string) => body.slice(0, body.indexOf('</button>'));

afterEach(() => {
	store.shared = null;
	display.phone = false;
});

describe('Around', () => {
	it('says how many are around in words on Home, and opens a list of its own in a wide window', () => {
		rooms(true);
		const body = drawn();
		expect(button(body)).not.toContain('data-dock');
		expect(button(body)).toMatch(/3[\s\S]*around/);
		expect(button(body)).toContain('class="chevron');
		expect(button(body)).not.toContain('popovertarget="site-go"');
		expect(body).toContain('Around now');
	});

	it('lists everyone but you in that list, with where they are', () => {
		rooms(true);
		const body = drawn();
		expect(body).toContain('Person 1');
		expect(body).toContain('Person 2');
		expect(body.match(/class="row[ "]/g)).toHaveLength(2);
		expect(body).toContain('Feed');
	});

	it('opens the dock’s sheet on a phone, with no list of its own', () => {
		rooms(true);
		display.phone = true;
		const body = drawn();
		expect(button(body)).toMatch(/3[\s\S]*around/);
		expect(button(body)).toContain('popovertarget="site-go"');
		expect(body).not.toContain('Around now');
		expect(body).not.toContain('class="row');
		expect(body).not.toContain('class="who');
	});

	it('is the dot and the number alone in a dock, with the word for a screen reader', () => {
		rooms(true);
		display.phone = true;
		const body = drawn({ dock: true });
		const key = button(body);
		expect(key).toContain('data-dock');
		expect(key).toContain('class="live');
		expect(key).toMatch(/class="n mono[^"]*">[\s\S]*3/);
		expect(key).toMatch(/class="sr-only[^"]*">around\. See who, and where/);
		expect(key).not.toContain('class="chevron');
	});

	it('opens the dock’s sheet from the dock, and is lit while that is up', () => {
		rooms(true);
		display.phone = true;
		const shut = drawn({ dock: true });
		expect(button(shut)).toContain('popovertarget="site-go"');
		expect(button(shut)).not.toContain('data-open');
		expect(shut).not.toContain('class="who');
		expect(button(drawn({ dock: true, open: true }))).toContain('data-open');
	});

	it('gives no number until it is known who is around, and says it is looking', () => {
		rooms(false);
		display.phone = true;
		const key = button(drawn({ dock: true }));
		expect(key).toContain('data-looking');
		expect(key).not.toContain('class="n mono');
		expect(key).toContain('Looking for who is around');
		expect(button(drawn())).toContain('Looking around…');
	});
});
