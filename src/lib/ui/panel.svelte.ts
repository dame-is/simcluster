/**
 * Whether a side panel is open, remembered in this browser. The Map's is
 * the only one there is. A panel starts open.
 *
 * Only a wide window lets a panel be closed: on a phone the Map's panel sits
 * under the map and comes and goes by itself, so the component that uses
 * this hides its toggle there and ignores what is kept.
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
