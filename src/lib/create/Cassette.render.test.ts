import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Cassette from './Cassette.svelte';
import { blank, trackOf, type Tape } from './tape.ts';

function song(name: string): Tape {
	let tape = blank('3ltapeaaaaaaa', 0, name);
	for (const module of ['drums', 'synth', 'theremin'] as const) {
		tape = { ...tape, tracks: [...tape.tracks, trackOf(module, tape, `t${tape.tracks.length}`)] };
	}
	return { ...tape, bpm: 104, key: 5 };
}

const drawn = (props: { tape: Tape; label?: string; here?: boolean }) =>
	render(Cassette, { props: { ...props, onopen: () => {} } }).body;

describe('Cassette', () => {
	it('is one button, named for the tape, and for whoever saved it where that is said', () => {
		const body = drawn({ tape: song('Night bus'), label: 'Night bus, by Ada' });
		expect(body.match(/<button/g)).toHaveLength(1);
		expect(body).toContain('aria-label="Night bus, by Ada: open it on the board"');
		expect(body).toMatch(/<strong[^>]*>Night bus<\/strong>/);
		expect(drawn({ tape: song('Night bus') })).toContain(
			'aria-label="Night bus: open it on the board"'
		);
	});

	it('is a picture and no button when there is nothing to open', () => {
		const body = render(Cassette, { props: { tape: song('Night bus') } }).body;
		expect(body).not.toContain('<button');
		expect(body).toContain('aria-hidden="true"');
		expect(body).toMatch(/<strong[^>]*>Night bus<\/strong>/);
	});

	it('has a strip for each module, in the ink that module wears', () => {
		const tape = song('Night bus');
		const body = drawn({ tape });
		expect(body.match(/class="strip/g)).toHaveLength(3);
		for (const track of tape.tracks) expect(body).toContain(`--ink: var(--data-${track.ink})`);
	});

	it('says how long, how fast and in what key it is', () => {
		expect(drawn({ tape: song('Night bus') })).toContain('0:04 · 104 bpm · F soft');
	});

	it('says so when it is the one on the board', () => {
		const body = drawn({ tape: song('Night bus'), here: true });
		expect(body).toContain('On the board');
		expect(body).toContain('aria-current="true"');
		expect(body).not.toContain('104 bpm');
		expect(drawn({ tape: song('Night bus') })).not.toContain('aria-current');
	});

	it('writes a name as words, whatever is in it', () => {
		const body = drawn({ tape: song('<img src=x onerror=alert(1)>') });
		expect(body).not.toContain('<img');
		expect(body).toContain('&lt;img');
	});
});
