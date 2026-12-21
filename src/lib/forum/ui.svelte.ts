/**
 * What the reader has done to the forum this visit, kept while they go from
 * thread to thread and back: which replies they folded away, which reply
 * they are answering, and what they have written and not sent yet. None of
 * it is saved anywhere: a reload starts afresh.
 */

import { SvelteMap, SvelteSet } from 'svelte/reactivity';

class ForumUi {
	/** Replies folded away, with everything under them, by id. */
	collapsed = new SvelteSet<string>();
	/** The reply being answered in place, by id. One at a time. */
	answering = $state<string | null>(null);
	/** Words written and not sent yet, by what they answer: a reply's id, or the thread's. */
	drafts = new SvelteMap<string, string>();
	/** The reply just sent from under another reply, to bring into view once it is drawn. */
	reveal = $state<string | null>(null);

	toggle(id: string) {
		if (this.collapsed.has(id)) this.collapsed.delete(id);
		else this.collapsed.add(id);
	}

	/** Answer the reply with `id` in place, or stop answering it. */
	answer(id: string | null) {
		this.answering = this.answering === id ? null : id;
	}
}

export const forumUi = new ForumUi();
