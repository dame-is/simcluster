/**
 * Whether the dock on a phone is kept whole, or folded into the site's mark
 * (src/lib/ui/Header.svelte). The dock is along the foot of the screen,
 * where a thumb reaches, and so where a thumb also lands by mistake: while
 * typing, scrolling, or swiping the browser away. Folded, it is the mark
 * alone in the dock's left corner until the mark is pressed. Then the whole
 * dock comes out of it, and goes back into it on the way to another page,
 * at a press anywhere else, once the page has been scrolled, or at Escape.
 *
 * Which of the two is kept in this browser and not in the person's account,
 * as the minimap's corner is (src/lib/floor/corner.svelte.ts), since it is
 * a choice about the screen in front of them. Other tabs on the same
 * browser follow a change. Whether the folded dock is out for now is kept
 * nowhere: every page starts with it folded.
 */

export type DockMode = 'full' | 'folded';

export const DOCK_MODES: readonly { id: DockMode; name: string }[] = [
	{ id: 'full', name: 'Full' },
	{ id: 'folded', name: 'Folded' }
];

const KEY = 'simcluster:dock';
const isMode = (value: unknown): value is DockMode => DOCK_MODES.some((mode) => mode.id === value);

class DockFold {
	/** Whole, as it always was, until someone chooses otherwise. */
	mode = $state<DockMode>('full');
	/** With the dock folded, whether it has been brought out of the mark for now. */
	out = $state(false);

	constructor() {
		if (typeof window === 'undefined') return;
		try {
			const kept = localStorage.getItem(KEY);
			if (isMode(kept)) this.mode = kept;
		} catch {
			// Nowhere to keep it: the dock is whole each visit.
		}
		window.addEventListener('storage', (event) => {
			if (event.key === KEY && isMode(event.newValue)) this.set(event.newValue, false);
		});
	}

	set(mode: DockMode, keep = true) {
		this.mode = mode;
		this.out = false;
		if (!keep) return;
		try {
			localStorage.setItem(KEY, mode);
		} catch {
			// It still holds for this visit.
		}
	}
}

export const dockFold = new DockFold();
