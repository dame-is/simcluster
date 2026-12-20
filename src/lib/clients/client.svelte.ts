import { clientById, DEFAULT_CLIENT, isClient, linkIn, profileIn, type Client } from './clients.ts';

/**
 * The app this browser opens Bluesky links in: bsky.app until the visitor
 * picks another, and then that one, remembered here (never sent anywhere).
 * Every link to Bluesky on the site goes through this.
 */

const KEY = 'simcluster:client';

function read(): string {
	try {
		const kept = localStorage.getItem(KEY);
		return isClient(kept) ? kept : DEFAULT_CLIENT;
	} catch {
		return DEFAULT_CLIENT;
	}
}

class ChosenClient {
	id = $state(typeof localStorage === 'undefined' ? DEFAULT_CLIENT : read());

	get current(): Client {
		return clientById(this.id);
	}

	/** Open Bluesky links in this app from now on. */
	choose(id: string) {
		if (!isClient(id)) return;
		this.id = id;
		try {
			if (id === DEFAULT_CLIENT) localStorage.removeItem(KEY);
			else localStorage.setItem(KEY, id);
		} catch {
			// Chosen for this visit; it just won't be remembered.
		}
	}

	/** An account's profile in the chosen app. */
	profile(did: string) {
		return profileIn(this.id, did);
	}

	/** A bsky.app link, in the chosen app where it can show it. */
	link(href: string) {
		return linkIn(this.id, href);
	}
}

export const client = new ChosenClient();
