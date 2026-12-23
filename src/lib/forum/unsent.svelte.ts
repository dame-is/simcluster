/**
 * What a member has written in the rooms and not sent yet: an icebreaker
 * answer, a question, a poll, a comment on one, the answers marked in one
 * and a note for the whiteboard. It is kept while they go from page to
 * page, so words their server refuses after they have left the page go back
 * where they were written, and are there when they come back. The replies
 * under an answer keep their own (./ui.svelte.ts).
 *
 * None of it is saved anywhere, and it is forgotten when someone else, or
 * nobody, is signed in.
 */

import { SvelteMap } from 'svelte/reactivity';
import { whenAccountChanges } from '#lib/atproto/account-changes.svelte.ts';
import type { Note, NoteColor, PollMethod, PollResults } from '#lib/data/types.ts';
import { anyWords, keepsWords } from '#lib/update/stake.ts';

/** A poll as its form has it. */
export type PollDraft = {
	question: string;
	options: string[];
	results: PollResults;
	method: PollMethod;
	/** How long it runs: a place in DURATIONS (src/lib/data/polls.ts), or 'date' for `until`. */
	length: string;
	until: string;
};

/** A note as its editor has it. `id` is null for one that is not on the board yet. */
export type NoteDraft = { id: string | null; x: number; y: number; text: string; color: NoteColor };

const newPoll = (): PollDraft => ({
	question: '',
	options: ['', ''],
	results: 'voters',
	method: 'single',
	length: '0',
	until: ''
});

/** Put refused words back in their draft, unless something else has been written there since. */
function putBack(drafts: Map<string, string>, id: string, words: string): boolean {
	if (drafts.get(id)?.trim()) return false;
	drafts.set(id, words);
	return true;
}

export class Unsent {
	/** Answers to the icebreakers, by the question's id: the question open can change under the form. */
	answers = new SvelteMap<string, string>();
	/** The question whose answer is being changed. */
	changing = $state<string | null>(null);
	/** A question to add to the icebreakers. */
	question = $state('');

	poll = $state<PollDraft>(newPoll());
	/** Comments, by the poll's id. */
	comments = new SvelteMap<string, string>();
	/** The answers marked in a poll before Vote is pressed, by the poll's id: in order, if it is ranked. */
	marks = new SvelteMap<string, number[]>();

	/** The note being written on the whiteboard. */
	note = $state<NoteDraft | null>(null);
	/** Refused notes waiting for the editor, which holds one at a time. */
	#notes = $state.raw<NoteDraft[]>([]);

	/** Whether there is any of it. */
	get any(): boolean {
		return (
			anyWords([
				...this.answers.values(),
				...this.comments.values(),
				this.question,
				this.poll.question,
				...this.poll.options,
				this.note?.text ?? ''
			]) ||
			this.#notes.length > 0 ||
			[...this.marks.values()].some((picks) => picks.length > 0)
		);
	}

	giveBackAnswer(question: string, words: string, changing: boolean) {
		if (putBack(this.answers, question, words) && changing) this.changing ??= question;
	}

	giveBackQuestion(words: string) {
		if (!this.question.trim()) this.question = words;
	}

	giveBackComment(poll: string, words: string) {
		putBack(this.comments, poll, words);
	}

	/** Take the poll out of its form as it is sent, leaving a new one there. */
	takePoll(): PollDraft {
		const asked = this.poll;
		this.poll = newPoll();
		return asked;
	}

	giveBackPoll(asked: PollDraft) {
		const { question, options } = this.poll;
		if (!question.trim() && !options.some((option) => option.trim())) this.poll = asked;
	}

	/**
	 * A write to the note with `id` was refused. `was` is the note as it was
	 * sent, and `there` what the board has of it now, if anything: a note that
	 * is not there goes up as a new one when it is sent again.
	 */
	giveBackNote(id: string, was: NoteDraft, there: Note | undefined) {
		// Opened again meanwhile, it has these words in it already.
		if (this.note?.id === id) this.note.id = there?.id ?? null;
		else if (there?.text !== was.text.trim())
			this.#notes = [...this.#notes, { ...was, id: there?.id ?? null }];
	}

	/** Put the next refused note in the editor, once no other is in it. Null when there is nothing to do. */
	nextNote(): NoteDraft | null {
		if (this.note || !this.#notes.length) return null;
		const [next, ...rest] = this.#notes;
		this.#notes = rest;
		this.note = next;
		return next;
	}

	forget() {
		this.answers.clear();
		this.changing = null;
		this.question = '';
		this.poll = newPoll();
		this.comments.clear();
		this.marks.clear();
		this.note = null;
		this.#notes = [];
	}
}

export const unsent = new Unsent();
whenAccountChanges(() => unsent.forget());
keepsWords(() => unsent.any);
