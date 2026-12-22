import { describe, expect, it } from 'vitest';
import { RepliesUi } from './ui.svelte.ts';

/** What the reader has done to a set of replies: what happens to one of theirs that was refused. */

const words = 'a long thought';

describe('a reply that was refused', () => {
	it('goes back in its box, which opens again', () => {
		const ui = new RepliesUi();
		ui.giveBack('a', words);
		expect(ui.drafts.get('a')).toBe(words);
		expect(ui.answering).toBe('a');
	});

	it('leaves whatever has been written there since', () => {
		const ui = new RepliesUi();
		ui.drafts.set('a', 'something else');
		ui.giveBack('a', words);
		expect(ui.drafts.get('a')).toBe('something else');
	});

	it('is kept for later when another box is open', () => {
		const ui = new RepliesUi();
		ui.answer('b');
		ui.giveBack('a', words);
		expect(ui.drafts.get('a')).toBe(words);
		expect(ui.answering).toBe('b');
	});
});
