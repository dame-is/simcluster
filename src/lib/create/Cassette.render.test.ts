import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ShelfTape } from '#lib/data/types.ts';
import Cassette from './Cassette.svelte';
import { blank, trackOf, type Tape } from './tape.ts';

function song(name: string): Tape {
	let tape = blank('3ltapeaaaaaaa', 0, name);
	for (const module of ['drums', 'synth', 'theremin'] as const) {
		tape = { ...tape, tracks: [...tape.tracks, trackOf(module, tape, `t${tape.tracks.length}`)] };
	}
	return { ...tape, bpm: 104, key: 5 };
}

const entry = (name = 'Night bus'): ShelfTape => ({
	id: 'did:plc:ada/3ltapeaaaaaaa',
	by: { id: 'did:plc:ada', name: 'Ada' },
	at: 0,
	changed: 0,
	tape: song(name),
	from: null
});

const drawn = (props: { entry: ShelfTape; here?: boolean }) =>
	render(Cassette, { props: { ...props, onopen: () => {} } }).body;

describe('Cassette', () => {
	it('is one button, named for the tape and whoever put it up', () => {
		const body = drawn({ entry: entry() });
		expect(body.match(/<button/g)).toHaveLength(1);
		expect(body).toContain('aria-label="Night bus, by Ada: open it on the board"');
		expect(body).toMatch(/<strong[^>]*>Night bus<\/strong>/);
	});

	it('has a strip for each module, in the ink that module wears', () => {
		const body = drawn({ entry: entry() });
		expect(body.match(/class="strip/g)).toHaveLength(3);
		const inks = entry().tape.tracks.map((track) => track.ink);
		for (const ink of inks) expect(body).toContain(`--ink: var(--data-${ink})`);
	});

	it('says how long, how fast and in what key it is', () => {
		expect(drawn({ entry: entry() })).toContain('0:04 · 104 bpm · F soft');
	});

	it('says so when it is the one on the board', () => {
		const body = drawn({ entry: entry(), here: true });
		expect(body).toContain('On the board');
		expect(body).toContain('aria-current="true"');
		expect(body).not.toContain('104 bpm');
		expect(drawn({ entry: entry() })).not.toContain('aria-current');
	});

	it('writes a name as words, whatever is in it', () => {
		const body = drawn({ entry: entry('<img src=x onerror=alert(1)>') });
		expect(body).not.toContain('<img');
		expect(body).toContain('&lt;img');
	});
});
