import { render } from 'svelte/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BiskFile } from './bisk.ts';
import BiskRoom from './BiskRoom.svelte';
import type { MuseumFile } from './museum.ts';
import MuseumRoom from './MuseumRoom.svelte';

/**
 * What the Museum and BiskBot rooms say of an address that names something
 * newer than their file, before and after the top-up is over (./live.ts).
 */

const { page } = vi.hoisted(() => ({ page: { url: new URL('https://simcluster.net/') } }));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

const bisk: BiskFile = {
	gathered: '2026-12-20T00:00:00Z',
	bot: 'did:plc:bot',
	people: [['did:plc:ann', 'ann.test']],
	builds: [{ r: '1', t: 1_766_000_000, d: 'success', p: 0, s: 'pancakes' }]
};
const museum: MuseumFile = {
	gathered: '2026-12-20T00:00:00Z',
	curator: 'did:plc:norvid',
	artists: [['did:plc:ann', 'ann.test']],
	wings: [
		{ n: 1, root: 'a', pieces: [{ r: 'p1', t: 1_770_000_000, a: 0, q: 'x' }] },
		{ n: 2, root: 'b', pieces: [{ r: 'p2', t: 1_780_000_000, a: 0, q: 'y' }] }
	]
};

const at = (search: string) => (page.url = new URL(`https://simcluster.net/landmarks${search}`));
const biskRoom = (live: boolean | null) =>
	render(BiskRoom, { props: { file: { ...bisk, live } } }).body;
const museumRoom = (live: boolean | null) =>
	render(MuseumRoom, { props: { file: { ...museum, live } } }).body;

beforeEach(() => {
	vi.stubGlobal('fetch', () => new Promise(() => {}));
});

describe('the BiskBot room', () => {
	it('waits for the top-up before it says there is no such site', () => {
		at('?site=waffles');
		expect(biskRoom(null)).toContain('Reading the bot’s newest records…');
		expect(biskRoom(null)).not.toContain('No site by that name');
		expect(biskRoom(false)).toContain('No site by that name');
	});

	it('waits before it counts what someone it doesn’t know asked for', () => {
		at('?who=did:plc:bea');
		expect(biskRoom(null)).toContain('Reading the bot’s newest records…');
		expect(biskRoom(true)).toContain('0 sites');
	});

	it('opens what the file has at once', () => {
		at('?site=pancakes');
		expect(biskRoom(null)).toContain('pancakes.bisks.net');
		at('?who=did:plc:ann');
		expect(biskRoom(null)).toContain('What @ann.test asked for');
		at('');
		expect(biskRoom(null)).toContain('Just built');
	});
});

describe('the Museum', () => {
	it('waits for the top-up before it says nothing hangs there', () => {
		for (const search of ['?piece=p3', '?gallery=2-2027-01', '?artist=did:plc:bea']) {
			at(search);
			expect(museumRoom(null)).toContain('Reading what was hung since…');
			expect(museumRoom(null)).not.toContain('Nothing hangs there');
			expect(museumRoom(false)).toContain('Nothing hangs there');
		}
	});

	it('opens what the file has at once', () => {
		at('?piece=p2');
		expect(museumRoom(null)).toContain('Piece 1 by @ann.test');
	});
});
