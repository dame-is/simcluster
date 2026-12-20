/**
 * How the directory lays its accounts out, remembered in this browser:
 *
 * - `cards`, a grid of small cards (the first and usual way);
 * - `list`, one fuller card to a row, with the bio and the counts that
 *   Bluesky gives for each account;
 * - `ledger`, one line to an account, in columns, for reading down.
 *
 * Only the directory's own list changes with it. The mutuals on an
 * account's page stay as cards.
 */

export type View = 'cards' | 'list' | 'ledger';

export const VIEWS: readonly { id: View; name: string; title: string }[] = [
	{ id: 'cards', name: 'Cards', title: 'Small cards in a grid' },
	{ id: 'list', name: 'List', title: 'Fuller cards, one to a row, with bios' },
	{ id: 'ledger', name: 'Ledger', title: 'One line to an account, in columns' }
];

const KEY = 'simcluster:directory:view';

const isView = (value: unknown): value is View => VIEWS.some((view) => view.id === value);

function kept(): View {
	try {
		const value = localStorage.getItem(KEY);
		return isView(value) ? value : 'cards';
	} catch {
		return 'cards';
	}
}

class DirectoryView {
	current = $state<View>('cards');

	constructor() {
		if (typeof document !== 'undefined') this.current = kept();
	}

	set(view: View) {
		this.current = view;
		try {
			if (view === 'cards') localStorage.removeItem(KEY);
			else localStorage.setItem(KEY, view);
		} catch {
			// The choice just won't be remembered.
		}
	}
}

export const directoryView = new DirectoryView();
