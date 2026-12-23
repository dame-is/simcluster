/**
 * What the reader has done in the redth.at room this visit, kept while they
 * go from post to post and back. None of it is saved: a reload starts
 * afresh, and what they were writing goes when they sign out. Whether the
 * posts are a floor or a ledger is saved, in the browser (./view.svelte.ts).
 */

import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { whenAccountChanges } from '#lib/atproto/account-changes.svelte.ts';
import { anyWords, keepsWords } from '#lib/update/stake.ts';
import type { Sort } from './community.ts';

class RedthatUi {
	sort = $state<Sort>('hot');
	/** The topic the list is narrowed to, or null for every post. */
	topic = $state<string | null>(null);
	/** The post picked on the floor, by id, whose card stands beside it. None picked is the first. */
	picked = $state<string | null>(null);
	/** Comments folded away, with everything under them, by id. */
	collapsed = new SvelteSet<string>();
	/** The comment being answered in place, by id. One at a time. */
	answering = $state<string | null>(null);
	/** Words written and not sent yet, by what they answer: a comment's id, or the post's. */
	drafts = new SvelteMap<string, string>();
	/** The comment just sent from under another, to bring into view once it is drawn. */
	reveal = $state<string | null>(null);

	toggle(id: string) {
		if (this.collapsed.has(id)) this.collapsed.delete(id);
		else this.collapsed.add(id);
	}

	/** Answer the comment with `id` in place, or stop answering it. */
	answer(id: string | null) {
		this.answering = this.answering === id ? null : id;
	}

	forget() {
		this.answering = null;
		this.drafts.clear();
	}
}

export const redthatUi = new RedthatUi();
whenAccountChanges(() => redthatUi.forget());
keepsWords(() => anyWords(redthatUi.drafts.values()));
