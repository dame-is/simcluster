/**
 * Whether a side panel is open. The floor's panel and the Map's are each
 * remembered on their own, in this browser. A panel starts open.
 *
 * Only a wide window lets a panel be closed: on a phone the Map's panel sits
 * under the map and the floor's is a sheet over the foot of it, and each
 * comes and goes by itself, so the components that use this hide their
 * toggle there and ignore what is kept.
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
	floor: new SidePanel('floor'),
	map: new SidePanel('map')
};
