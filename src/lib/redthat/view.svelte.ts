/**
 * Which way the redth.at room lays its posts out, the floor or the ledger
 * (./layout.ts), remembered in this browser as the directory's view is
 * (src/lib/directory/view.svelte.ts). It is about the screen in front of
 * the person, so it is kept here and not in their account: a phone may
 * suit the ledger and a laptop the floor. The floor is the usual way, and
 * is what a browser that has kept nothing gets.
 */

import { readView, type View } from './layout.ts';

const KEY = 'simcluster:redthat:view';

class RedthatView {
	current = $state<View>('floor');

	constructor() {
		if (typeof document === 'undefined') return;
		try {
			this.current = readView(localStorage.getItem(KEY));
		} catch {
			// The floor, then.
		}
	}

	set(view: View) {
		this.current = view;
		try {
			if (view === 'floor') localStorage.removeItem(KEY);
			else localStorage.setItem(KEY, view);
		} catch {
			// The choice just won't be remembered.
		}
	}
}

export const redthatView = new RedthatView();
