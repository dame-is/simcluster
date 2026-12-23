/**
 * What the reader has done to a set of replies this visit, kept while they
 * go from page to page and back: which replies they folded away, which one
 * they are answering, and what they have written and not sent yet. None of
 * it is saved anywhere: a reload starts afresh, and so does signing out.
 * The forum keeps one, and the icebreakers another, for the replies under
 * their answers.
 */

import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { whenAccountChanges } from '#lib/atproto/account-changes.svelte.ts';
import { anyWords, keepsWords } from '#lib/update/stake.ts';

export class RepliesUi {
	/** Replies folded away, with everything under them, by id. */
	collapsed = new SvelteSet<string>();
	/**
	 * What is being answered in place, by id, one at a time: a reply, or (in
	 * the icebreakers) an answer.
	 */
	answering = $state<string | null>(null);
	/** Whether they opened that box themselves, so the caret goes in it. */
	pressed = $state(false);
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
		this.pressed = true;
	}

	/**
	 * A reply to what has `id` was refused: its words go back in its box,
	 * unless something else has been written there, and the box opens again,
	 * unless another is open. The caret stays where it is: they may be
	 * writing something else by then.
	 */
	giveBack(id: string, words: string) {
		if (this.drafts.get(id)?.trim()) return;
		this.drafts.set(id, words);
		if (this.answering) return;
		this.answering = id;
		this.pressed = false;
	}

	forget() {
		this.collapsed.clear();
		this.answering = null;
		this.drafts.clear();
		this.reveal = null;
	}
}

export const forumUi = new RepliesUi();

export const icebreakersUi = new RepliesUi();

keepsWords(() => anyWords(forumUi.drafts.values()) || anyWords(icebreakersUi.drafts.values()));

whenAccountChanges(() => {
	forumUi.forget();
	icebreakersUi.forget();
});
