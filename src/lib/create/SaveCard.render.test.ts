import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { ShelfTape } from '#lib/data/types.ts';
import { groupShelf, type Card } from './group.svelte.ts';
import SaveCard from './SaveCard.svelte';
import { blank, trackOf } from './tape.ts';

const theirs: ShelfTape = {
	id: 'did:plc:ada/3ltapeaaaaaaa',
	by: { id: 'did:plc:ada', name: 'Ada' },
	at: 0,
	changed: 0,
	tape: { ...blank('x', 0, 'Night bus'), tracks: [trackOf('drums', blank('x', 0), 't0')] },
	from: null
};

function drawn(card: Card | null) {
	groupShelf.card = card;
	return render(SaveCard).body;
}

describe('SaveCard', () => {
	afterEach(() => {
		groupShelf.card = null;
	});

	it('is empty until Save brings it up', () => {
		expect(drawn(null)).not.toContain('<h2');
	});

	it('asks before a first save, with the tape’s name to settle and who will see it', () => {
		const body = drawn({ is: 'first', from: null, voices: false });
		expect(body).toContain('Save to the group’s shelf');
		expect(body).toMatch(/<input[^>]*class="field/);
		expect(body).toContain('Everyone in the group can play it');
		expect(body).toMatch(/type="submit"/);
		expect(body).toContain('Not now');
		expect(body).not.toContain('made from');
		expect(body).not.toContain('A voice stays');
	});

	it('says what the tape was made from, and that a voice stays behind', () => {
		const body = drawn({ is: 'first', from: theirs, voices: true });
		expect(body).toContain('made from “Night bus” by Ada');
		expect(body).toContain('A voice stays in this browser');
	});

	it('offers signing in again where the sign-in falls short, and nothing to save with', () => {
		const body = drawn({ is: 'short', refused: false });
		expect(body).toContain('Sign in again to save');
		expect(body).toMatch(/<button[^>]*>\s*Sign in again\s*<\/button>/);
		expect(body).not.toMatch(/type="submit"/);
		expect(body).not.toContain('would not keep');
		expect(drawn({ is: 'short', refused: true })).toContain('Your server would not keep the tape');
	});

	it('says why a tape cannot be saved, with only OK to press', () => {
		const body = drawn({ is: 'cannot', words: 'There is nothing on this tape to save yet.' });
		expect(body).toContain('There is nothing on this tape to save yet.');
		expect(body).toMatch(/<button[^>]*>OK<\/button>/);
		expect(body).not.toContain('Sign in again');
	});
});
