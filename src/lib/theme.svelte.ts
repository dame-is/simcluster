/**
 * Light or dark. The site follows the system until the visitor chooses, and
 * the choice is kept in this browser. src/app.html sets `data-theme` on
 * <html> before the first paint, so a reload never flashes the other one;
 * from then on this module keeps it in step.
 */

export const THEMES = [
	{ id: 'system', name: 'System' },
	{ id: 'light', name: 'Light' },
	{ id: 'dark', name: 'Dark' }
] as const;

export type ThemeChoice = (typeof THEMES)[number]['id'];
export type Shade = 'light' | 'dark';

const KEY = 'simcluster:theme';
const isChoice = (v: unknown): v is ThemeChoice => THEMES.some((t) => t.id === v);

const inBrowser = typeof document !== 'undefined';
const dark = inBrowser ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function stored(): ThemeChoice {
	try {
		const kept = localStorage.getItem(KEY);
		return isChoice(kept) ? kept : 'system';
	} catch {
		return 'system';
	}
}

class Theme {
	/** What the visitor asked for. */
	choice = $state<ThemeChoice>(inBrowser ? stored() : 'system');
	/** What the system is showing right now. */
	system = $state<Shade>(dark?.matches ? 'dark' : 'light');
	/** What the page is wearing. */
	shade = $derived<Shade>(this.choice === 'system' ? this.system : this.choice);

	constructor() {
		dark?.addEventListener('change', (event) => {
			this.system = event.matches ? 'dark' : 'light';
			this.wear();
		});
	}

	set(choice: ThemeChoice) {
		this.choice = choice;
		try {
			if (choice === 'system') localStorage.removeItem(KEY);
			else localStorage.setItem(KEY, choice);
		} catch {
			// The choice just won't be remembered.
		}
		this.wear();
	}

	/** The next choice round the loop: system, light, dark. */
	next(): ThemeChoice {
		return THEMES[(THEMES.findIndex((t) => t.id === this.choice) + 1) % THEMES.length].id;
	}

	private wear() {
		document.documentElement.dataset.theme = this.shade;
	}
}

export const theme = new Theme();
