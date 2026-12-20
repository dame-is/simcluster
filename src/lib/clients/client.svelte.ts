import {
	ASK,
	clientById,
	declaredName,
	DEFAULT_CLIENT,
	isChoice,
	isClient,
	linkIn,
	linkInDeclared,
	profileIn,
	profileInDeclared
} from './clients.ts';
import type { DeclaredClient } from './preferred-clients.ts';

/**
 * Which app a Bluesky link on the site opens in. Every link to Bluesky goes
 * through this. In order:
 *
 * 1. The app picked on this site (`picked`), or asking each time if that is
 *    what was picked. Kept in this browser, and in the person's settings
 *    space once they sign in (src/lib/settings).
 * 2. Otherwise, for someone signed in, the app they have declared for
 *    Bluesky links in their public Aturi declaration, for this kind of
 *    device (`declared`, read by ./declaration.svelte.ts).
 * 3. Otherwise the site asks: links are written for bsky.app, and pressing
 *    one opens a short list of apps beside it (./LinkPicker.svelte).
 */

const KEY = 'simcluster:client';

function read(): string | null {
	try {
		const kept = localStorage.getItem(KEY);
		return isChoice(kept) ? kept : null;
	} catch {
		return null;
	}
}

class ChosenClient {
	/** Picked on this site: an app's id, or `ASK`. Null when nothing has been picked here. */
	picked = $state<string | null>(typeof localStorage === 'undefined' ? null : read());
	/** The app the signed-in person has declared for Bluesky links on this kind of device, if any. */
	declared = $state.raw<DeclaredClient | null>(null);

	/** Whether links follow the person's declaration, because nothing was picked here. */
	get following(): boolean {
		return this.picked === null && this.declared !== null;
	}

	/** Whether pressing a link asks which app to open it in. */
	get asking(): boolean {
		return this.picked === ASK || (this.picked === null && this.declared === null);
	}

	/** The app on this site's list that links open in, when they open in one. */
	get id(): string | null {
		if (this.picked !== null) return this.picked === ASK ? null : this.picked;
		const waypoint = this.declared?.waypoint;
		return waypoint && isClient(waypoint) ? waypoint : null;
	}

	/** What to call the app links open in. Null while the site asks. */
	get name(): string | null {
		if (this.asking) return null;
		if (this.picked !== null) return clientById(this.picked).name;
		return this.declared ? declaredName(this.declared) : null;
	}

	/** "in Blacksky", for a label such as "Open in Blacksky", or "in…" while the site asks. */
	get inApp(): string {
		return this.name ? `in ${this.name}` : 'in…';
	}

	/** Open Bluesky links in this app from now on, or ask each time (`ASK`). */
	choose(id: string) {
		if (!isChoice(id)) return;
		this.picked = id;
		try {
			localStorage.setItem(KEY, id);
		} catch {
			// Chosen for this visit; it just won't be remembered.
		}
	}

	/** Forget the app picked here, so the person's declaration decides, or the site asks. */
	clear() {
		this.picked = null;
		try {
			localStorage.removeItem(KEY);
		} catch {
			// Nothing was kept, then.
		}
	}

	/** An account's profile, in the app links open in (on bsky.app while the site asks). */
	profile(did: string): string {
		if (this.picked !== null)
			return profileIn(this.picked === ASK ? DEFAULT_CLIENT : this.picked, did);
		if (this.declared) return profileInDeclared(this.declared, did);
		return profileIn(DEFAULT_CLIENT, did);
	}

	/** A bsky.app link, in the app links open in where it can show it. */
	link(href: string): string {
		if (this.picked !== null) return this.picked === ASK ? href : linkIn(this.picked, href);
		if (this.declared) return linkInDeclared(this.declared, href);
		return href;
	}
}

export const client = new ChosenClient();
