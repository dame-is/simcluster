/**
 * What the reader has done to a set of replies this visit, kept while they
 * go from page to page and back: which replies they folded away, which one
 * they are answering, and what they have written and not sent yet. None of
 * it is saved anywhere: a reload starts afresh. The forum keeps one, and
 * the icebreakers another, for the replies under their answers.
 */

import { SvelteMap, SvelteSet } from 'svelte/reactivity';

export class RepliesUi {
	/** Replies folded away, with everything under them, by id. */
	collapsed = new SvelteSet<string>();
	/**
	 * What is being answered in place, by id, one at a time: a reply, or (in
	 * the icebreakers) an answer.
	 */
	answering = $state<string | null>(null);
	/** Words written and not sent yet, by what they answer: a reply's id, or the thread's or the answer's. */
	drafts = new SvelteMap<string, string>();
	/** The reply just sent from under another reply, to bring into view once it is drawn. */
	reveal = $state<string | null>(null);

	toggle(id: string) {
		if (this.collapsed.has(id)) this.collapsed.delete(id);
		else this.collapsed.add(id);
	}

	/** Answer what has `id` in place, or stop answering it. */
	answer(id: string | null) {
		this.answering = this.answering === id ? null : id;
	}

	/**
	 * A reply to what has `id` was refused: its words go back in its box,
	 * unless something else has been written there, and the box opens again,
	 * unless another is open.
	 */
	giveBack(id: string, words: string) {
		if (this.drafts.get(id)?.trim()) return;
		this.drafts.set(id, words);
		this.answering ??= id;
	}
}

export const forumUi = new RepliesUi();

/** The replies under the icebreakers' answers. */
export const icebreakersUi = new RepliesUi();
