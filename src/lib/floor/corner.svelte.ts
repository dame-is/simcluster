/**
 * The minimap in the corner of the window (MinimapCorner.svelte): open,
 * folded down to a button that says how many are around, or off. It is kept
 * in this browser and not in the person's account, since whether a corner of
 * the screen has room for it depends on the screen. Other tabs on the same
 * browser follow a change.
 */

export type CornerMode = 'open' | 'folded' | 'off';

export const CORNER_MODES: readonly { id: CornerMode; name: string }[] = [
	{ id: 'open', name: 'Open' },
	{ id: 'folded', name: 'Folded' },
	{ id: 'off', name: 'Off' }
];

const KEY = 'simcluster:minimap';
const isMode = (value: unknown): value is CornerMode =>
	CORNER_MODES.some((mode) => mode.id === value);

class Corner {
	/** Folded until someone opens it: the button is small, and says how many are around. */
	mode = $state<CornerMode>('folded');

	constructor() {
		if (typeof window === 'undefined') return;
		try {
			const kept = localStorage.getItem(KEY);
			if (isMode(kept)) this.mode = kept;
		} catch {
			// Nowhere to keep it: it starts folded each visit.
		}
		window.addEventListener('storage', (event) => {
			if (event.key === KEY && isMode(event.newValue)) this.mode = event.newValue;
		});
	}

	set(mode: CornerMode) {
		this.mode = mode;
		try {
			localStorage.setItem(KEY, mode);
		} catch {
			// It still holds for this visit.
		}
	}
}

export const corner = new Corner();
