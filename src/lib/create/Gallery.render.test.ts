import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShelfTape } from '#lib/data/types.ts';
import Gallery from './Gallery.svelte';
import { gallery } from './gallery.svelte.ts';
import { groupShelf } from './group.svelte.ts';
import { shelfOf } from './group.ts';
import { BOARD } from './pages.ts';
import { blank, trackOf, type Kind } from './tape.ts';

const on = (id: string, who: string, name: string, kinds: Kind[], over: Partial<ShelfTape> = {}) =>
	({
		id: `did:plc:${who.toLowerCase()}/${id}`,
		by: { id: `did:plc:${who.toLowerCase()}`, name: who },
		at: 0,
		changed: 0,
		tape: {
			...blank('x', 0, name),
			tracks: kinds.map((kind, i) => trackOf(kind, blank('x', 0), `t${i}`))
		},
		from: null,
		...over
	}) satisfies ShelfTape;

const bus = on('3ltapeaaaaaaa', 'Ada', 'Night bus', ['drums', 'synth'], { at: 1 });
const rain = on('3ltapeaaaaaab', 'Bo', 'Paper rain', ['strings'], { at: 2, from: bus.id });

/** The gallery over a shelf in the order the rooms give it: the tape saved last first. */
function drawn(shelf: ShelfTape[]) {
	vi.spyOn(groupShelf, 'tapes', 'get').mockReturnValue(shelfOf(shelf));
	return render(Gallery, { props: { onshelf: () => {} } }).body;
}

describe('Gallery', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		gallery.set({ find: '', order: 'new', by: null, with: [] });
	});

	it('says so when nothing is on the shelf, with the way to the board and no keys to look with', () => {
		const body = drawn([]);
		expect(body).toContain('Nothing on the shelf yet');
		expect(body).toContain(`href="${BOARD}"`);
		expect(body).toContain('0 tapes');
		expect(body).not.toContain('role="search"');
	});

	it('lays the tapes out newest first, each with a key to play it and who saved it', () => {
		const body = drawn([bus, rain]);
		expect(body).toContain('2 tapes');
		expect(body.indexOf('Paper rain')).toBeLessThan(body.indexOf('Night bus'));
		expect(body).toContain('aria-label="Play Paper rain, by Bo"');
		expect(body).toContain('aria-label="Play Night bus, by Ada"');
		expect(body).toContain('1 tape made from it');
		expect(body).toMatch(/Made from\s*<button[^>]*>\s*“Night bus”/);
	});

	it('has keys for finding, the order, whose and which instruments', () => {
		const body = drawn([bus, rain]);
		expect(body).toContain('role="search"');
		expect(body).toContain('type="search"');
		for (const name of ['Newest', 'Oldest', 'Most made from', 'A to Z', 'Fastest', 'Slowest'])
			expect(body).toContain(`>${name}</option>`);
		expect(body).toContain('Everyone');
		expect(body).toMatch(/Ada \(1\)/);
		expect(body).toContain('-with"');
		for (const kind of ['Drums', 'Synth', 'Strings']) expect(body).toContain(kind);
		expect(body).not.toContain('Theremin');
	});

	it('leaves out whose and which when there is one of each to choose from', () => {
		const body = drawn([rain]);
		expect(body).not.toContain('Everyone');
		expect(body).not.toContain('-with"');
		expect(body).toContain('Made from a tape that is not on the shelf now');
	});

	it('keeps to what was chosen, and says how many of the shelf that leaves', () => {
		gallery.set({ with: ['strings'] });
		const body = drawn([bus, rain]);
		expect(body).toContain('1 of 2 tapes');
		expect(body).toContain('Show them all');
		expect(body).toContain('aria-label="Play Paper rain, by Bo"');
		expect(body).not.toContain('aria-label="Play Night bus, by Ada"');
	});

	it('says when nothing fits what was chosen', () => {
		gallery.set({ find: 'no such tape' });
		const body = drawn([bus, rain]);
		expect(body).toContain('No tape on the shelf fits that.');
		expect(body).toContain('0 of 2 tapes');
	});
});
