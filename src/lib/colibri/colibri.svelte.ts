/**
 * The Chat room's hold on the channel of Colibri's that this build shows
 * (COLIBRI in src/lib/atproto/config.ts): opened for a member when they first
 * go to it, and closed when they sign out or stop being a member. The code
 * for it loads only then. On a build that shows none it is never opened.
 *
 * What the member has half written there is kept here too, while they go
 * from channel to channel, as the site's own channels keep theirs.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { whenAccountChanges } from '#lib/atproto/account-changes.svelte.ts';
import { RoomSpace } from '#lib/atproto/room-space.svelte.ts';
import { keepsWords } from '#lib/update/stake.ts';

export const colibri = new RoomSpace(() => import('./space.svelte.ts').then((m) => m.ColibriSpace));

/** Open it again from the start: a space that wouldn't let someone in stops looking. */
export function openAgain(session: OAuthSession | null) {
	void colibri.connect(null, false);
	void colibri.connect(session, true);
}

class Writing {
	text = $state('');
	/** The message it answers, by id, or null for one of its own. */
	replyTo = $state<string | null>(null);

	forget() {
		this.text = '';
		this.replyTo = null;
	}
}

export const writing = new Writing();
whenAccountChanges(() => writing.forget());
keepsWords(() => !!writing.text.trim());
