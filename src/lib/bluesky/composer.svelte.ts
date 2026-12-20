/**
 * Whether the post composer is open, and the draft it keeps. The bar opens
 * it (src/lib/ui/Header.svelte); its code, Composer.svelte and what it uses,
 * is loaded the first time it opens, so a visitor who never posts never
 * downloads it.
 *
 * A draft is kept in this browser for each account until it is posted or
 * discarded: closing the composer, reloading, or going to the person's
 * server to allow posting does not lose it. After that trip the composer
 * opens again by itself.
 */

const DRAFT = 'simcluster:draft:';
/** Set in this tab while away allowing posting: open the composer on the way back. */
const REOPEN = 'simcluster:compose';

class Composer {
	/** Whether it has been opened this visit, so its code is loaded and it keeps its state. */
	wanted = $state(false);
	open = $state(false);

	show() {
		this.wanted = true;
		this.open = true;
	}

	hide() {
		this.open = false;
	}

	/** Open again after coming back from the person's server. */
	comeBackTo() {
		try {
			sessionStorage.setItem(REOPEN, '1');
		} catch {
			// They open it themselves when they are back.
		}
	}

	/** Open it if this tab is just back from allowing posting. */
	resume() {
		try {
			if (sessionStorage.getItem(REOPEN) !== '1') return;
			sessionStorage.removeItem(REOPEN);
		} catch {
			return;
		}
		this.show();
	}
}

export const composer = new Composer();

export function readDraft(did: string): string {
	try {
		return localStorage.getItem(DRAFT + did) ?? '';
	} catch {
		return '';
	}
}

export function keepDraft(did: string, text: string) {
	try {
		if (text.trim()) localStorage.setItem(DRAFT + did, text);
		else localStorage.removeItem(DRAFT + did);
	} catch {
		// Kept for as long as the page is open, then.
	}
}

export const dropDraft = (did: string) => keepDraft(did, '');
