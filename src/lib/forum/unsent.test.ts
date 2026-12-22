import { beforeEach, describe, expect, it } from 'vitest';
import type { Note } from '#lib/data/types.ts';
import { Unsent, type NoteDraft } from './unsent.svelte.ts';

/** What a member has written and not sent yet: where it goes when it is refused, and that it can be forgotten. */

const words = 'a long thought';
let unsent: Unsent;
beforeEach(() => {
	unsent = new Unsent();
});

describe('an icebreaker answer that was refused', () => {
	it('goes back in its question’s box', () => {
		unsent.giveBackAnswer('q1', words, false);
		expect(unsent.answers.get('q1')).toBe(words);
		expect(unsent.changing).toBeNull();
	});

	it('is being changed again, if it was a change', () => {
		unsent.giveBackAnswer('q1', words, true);
		expect(unsent.changing).toBe('q1');
	});

	it('leaves what has been written there since', () => {
		unsent.answers.set('q1', 'something else');
		unsent.giveBackAnswer('q1', words, true);
		expect(unsent.answers.get('q1')).toBe('something else');
		expect(unsent.changing).toBeNull();
	});
});

it('puts a refused comment back under its poll, and a question back in its box, unless there is another', () => {
	unsent.giveBackComment('p1', words);
	unsent.giveBackQuestion(words);
	unsent.giveBackComment('p1', 'an older one');
	unsent.giveBackQuestion('an older one');
	expect(unsent.comments.get('p1')).toBe(words);
	expect(unsent.question).toBe(words);
});

describe('a poll that was refused', () => {
	const write = () => {
		unsent.poll.question = 'Tea?';
		unsent.poll.options = ['Yes', 'No', 'Later'];
		unsent.poll.method = 'ranked';
	};

	it('goes back in the form, which is empty until then', () => {
		write();
		const asked = unsent.takePoll();
		expect(unsent.poll).toMatchObject({ question: '', options: ['', ''], method: 'single' });
		unsent.giveBackPoll(asked);
		expect(unsent.poll).toMatchObject({
			question: 'Tea?',
			options: ['Yes', 'No', 'Later'],
			method: 'ranked'
		});
	});

	it('leaves another that has been started', () => {
		write();
		const asked = unsent.takePoll();
		unsent.poll.options[1] = 'Coffee';
		unsent.giveBackPoll(asked);
		expect(unsent.poll.options).toEqual(['', 'Coffee']);
	});
});

describe('a note that was refused', () => {
	const sent: NoteDraft = { id: null, x: 10, y: 20, text: `${words} `, color: 'data-2' };
	const onBoard = (id: string, text: string): Note => ({
		id,
		text,
		x: 10,
		y: 20,
		color: 'data-2',
		at: 0,
		moved: 0,
		by: { id: 'did:plc:me', name: 'Me' }
	});

	it('goes back in the editor, as a new note', () => {
		unsent.giveBackNote('n1', sent, undefined);
		expect(unsent.nextNote()).toEqual(sent);
		expect(unsent.note).toEqual(sent);
		expect(unsent.nextNote()).toBeNull();
	});

	it('goes back as a change, when the note it changed is still up', () => {
		unsent.giveBackNote('n1', { ...sent, id: 'n1' }, onBoard('n1', 'as it was'));
		expect(unsent.nextNote()).toMatchObject({ id: 'n1', text: sent.text });
	});

	it('waits while another note is being written', () => {
		const other = { ...sent, text: '' };
		unsent.note = other;
		unsent.giveBackNote('n1', sent, undefined);
		unsent.giveBackNote('n2', { ...sent, text: 'the second' }, undefined);
		expect(unsent.nextNote()).toBeNull();
		expect(unsent.note).toEqual(other);
		unsent.note = null;
		expect(unsent.nextNote()?.text).toBe(sent.text);
		unsent.note = null;
		expect(unsent.nextNote()?.text).toBe('the second');
	});

	it('keeps what has been added since, when it was opened again on its way', () => {
		unsent.note = { ...sent, id: 'n1', text: `${words} and more` };
		unsent.giveBackNote('n1', sent, undefined);
		// With no id, it goes up as a new note when it is done.
		expect(unsent.note).toEqual({ ...sent, id: null, text: `${words} and more` });
		unsent.note = null;
		expect(unsent.nextNote()).toBeNull();
	});

	it('is let go when the board has its words all the same', () => {
		unsent.giveBackNote('n1', { ...sent, id: 'n1' }, onBoard('n1', words));
		expect(unsent.nextNote()).toBeNull();
	});
});

it('forgets everything at once', () => {
	const empty = JSON.stringify(everything(new Unsent()));
	unsent.answers.set('q1', words);
	unsent.changing = 'q1';
	unsent.question = words;
	unsent.poll.question = words;
	unsent.poll.options[0] = words;
	unsent.comments.set('p1', words);
	unsent.marks.set('p1', [1]);
	const note: NoteDraft = { id: null, x: 0, y: 0, text: words, color: 'data-1' };
	unsent.note = { ...note };
	unsent.giveBackNote('n1', note, undefined);
	unsent.forget();
	expect(JSON.stringify(everything(unsent))).toBe(empty);
	expect(unsent.nextNote()).toBeNull();
});

const everything = ({ answers, changing, question, poll, comments, marks, note }: Unsent) => [
	[...answers],
	changing,
	question,
	poll,
	[...comments],
	[...marks],
	note
];
