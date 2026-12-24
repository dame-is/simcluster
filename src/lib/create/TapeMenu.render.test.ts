import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ShelfTape } from '#lib/data/types.ts';
import type { Mine } from './group.ts';
import { blank, trackOf, type Tape } from './tape.ts';
import TapeMenu from './TapeMenu.svelte';

function song(name: string): Tape {
	const tape = blank('local1', 0, name);
	return { ...tape, tracks: [trackOf('drums', tape, 't0')] };
}

const entry: ShelfTape = {
	id: 'did:plc:ada/3ltapeaaaaaaa',
	by: { id: 'did:plc:ada', name: 'Ada' },
	at: 0,
	changed: 0,
	tape: song('Night bus'),
	from: null
};

const drawn = (one: Mine) => render(TapeMenu, { props: { one, ondone: () => {} } }).body;
const items = (body: string) =>
	[...body.matchAll(/<button type="button"[^>]*>([^<]+)<\/button>/g)].map((m) => m[1].trim());

describe('TapeMenu', () => {
	it('is a button named for the tape, with a copy, a link and deleting under it', () => {
		const body = drawn({ tape: song('Night bus'), entry, local: true, kept: 'saved' });
		expect(body).toContain('aria-label="More for “Night bus”"');
		expect(items(body)).toEqual(['Make a copy', 'Copy link', 'Delete…']);
	});

	it('offers the saved one back only where the tape was changed here since', () => {
		const changed = drawn({ tape: song('Night bus'), entry, local: true, kept: 'changed' });
		expect(items(changed)).toContain('Back to the saved one…');
		const draft = drawn({ tape: song('Sketch'), entry: null, local: true, kept: 'draft' });
		expect(items(draft)).toEqual(['Make a copy', 'Copy link', 'Delete…']);
	});

	it('writes a name as words, whatever is in it', () => {
		const body = drawn({ tape: song('"><img src=x>'), entry: null, local: true, kept: 'draft' });
		expect(body).not.toContain('<img');
	});
});
