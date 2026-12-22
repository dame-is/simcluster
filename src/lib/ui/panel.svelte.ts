/**
 * Whether a side panel is open, remembered in this browser. The Map's is the
 * only one there is. This is a wide window's panel: on a phone the Map's
 * ignores what is kept here and follows src/lib/map/phonePanel.ts instead.
 */

const KEY = 'simcluster:panel:';

function kept(name: string): boolean {
	try {
		return localStorage.getItem(KEY + name) !== 'closed';
	} catch {
		return true;
	}
}

class SidePanel {
	open = $state(true);
	#name: string;

	constructor(name: string) {
		this.#name = name;
		if (typeof document !== 'undefined') this.open = kept(name);
	}

	toggle() {
		this.open = !this.open;
		try {
			if (this.open) localStorage.removeItem(KEY + this.#name);
			else localStorage.setItem(KEY + this.#name, 'closed');
		} catch {
			// The choice just won't be remembered.
		}
	}
}

export const panels = {
	map: new SidePanel('map')
};
