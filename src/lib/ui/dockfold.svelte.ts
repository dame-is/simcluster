/**
 * Whether the dock on a phone is kept whole, or folded into the site's mark
 * (src/lib/ui/Header.svelte), and which bottom corner the mark is in. The
 * dock is along the foot of the screen, where a thumb reaches, and so where
 * a thumb also lands by mistake: while typing, scrolling, or swiping the
 * browser away. Folded, it is the mark alone in one corner until the mark is
 * pressed. Then the whole dock comes out of it, and goes back into it on the
 * way to another page, at a press anywhere else, once the page has been
 * scrolled, or at Escape.
 *
 * While it is folded, what stands over the foot of the page above the dock
 * (Home's buttons, the little player, a note) comes down onto the mark's
 * row, clear of its corner, and goes back up as the dock comes out. Where
 * that is, src/app.css says: --dock-drop, --dock-aside-left and
 * --dock-aside-right.
 *
 * Both choices are kept in this browser and not in the person's account, as
 * the minimap's corner is (src/lib/floor/corner.svelte.ts), since they are
 * about the screen in front of them, and the hand that holds it. Other tabs
 * on the same browser follow a change. Whether the folded dock is out for
 * now is kept nowhere: every page starts with it folded.
 */

export type DockMode = 'full' | 'folded';
export type DockSide = 'left' | 'right';

export const DOCK_MODES: readonly { id: DockMode; name: string }[] = [
	{ id: 'full', name: 'Full' },
	{ id: 'folded', name: 'Folded' }
];

export const DOCK_SIDES: readonly { id: DockSide; name: string }[] = [
	{ id: 'left', name: 'Left' },
	{ id: 'right', name: 'Right' }
];

const KEY = 'simcluster:dock';
const SIDE_KEY = 'simcluster:dock-side';
const isMode = (value: unknown): value is DockMode => DOCK_MODES.some((mode) => mode.id === value);
const isSide = (value: unknown): value is DockSide => DOCK_SIDES.some((side) => side.id === value);

function keep(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// It still holds for this visit.
	}
}

class DockFold {
	/** Whole, as it always was, until someone chooses otherwise. */
	mode = $state<DockMode>('full');
	/** The corner the mark is in, folded: the left, where the dock starts, until someone chooses. */
	side = $state<DockSide>('left');
	/** With the dock folded, whether it has been brought out of the mark for now. */
	out = $state(false);

	constructor() {
		if (typeof window === 'undefined') return;
		try {
			const mode = localStorage.getItem(KEY);
			if (isMode(mode)) this.mode = mode;
			const side = localStorage.getItem(SIDE_KEY);
			if (isSide(side)) this.side = side;
		} catch {
			// Nowhere to keep them: the dock is whole each visit.
		}
		window.addEventListener('storage', (event) => {
			if (event.key === KEY && isMode(event.newValue)) this.set(event.newValue, false);
			if (event.key === SIDE_KEY && isSide(event.newValue)) this.side = event.newValue;
		});
	}

	set(mode: DockMode, kept = true) {
		this.mode = mode;
		this.out = false;
		if (kept) keep(KEY, mode);
	}

	/**
	 * Which corner the mark folds into. A folded dock goes across, and one
	 * out of the mark folds into the new corner, to show it.
	 */
	setSide(side: DockSide) {
		this.side = side;
		this.out = false;
		keep(SIDE_KEY, side);
	}
}

export const dockFold = new DockFold();
