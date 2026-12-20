/**
 * Whether the post composer is open, and what it was opened for: a new post
 * or thread, a reply, a quote, or an edit. The bar opens it for a new post
 * (src/lib/ui/Header.svelte); anything else on the site can open it for the
 * rest, with a post's AT URI:
 *
 *     composer.reply('at://did:plc:…/app.bsky.feed.post/…');
 *     composer.quote(uri);
 *     composer.edit(uri); // one of the signed-in person's own posts
 *
 * Its code, Composer.svelte and what it uses, is loaded the first time it
 * opens, so a visitor who never posts never downloads it. Drafts are kept
 * per account and per thing being written (drafts.ts).
 */

export type Intent =
	| { kind: 'new' }
	| { kind: 'reply'; uri: string }
	| { kind: 'quote'; uri: string }
	| { kind: 'edit'; uri: string };

/** The draft slot an intent writes to. */
export const slotOf = (intent: Intent) =>
	intent.kind === 'new' ? 'new' : `${intent.kind} ${intent.uri}`;

/** Set in this tab while away allowing posting: open the composer on the way back. */
const REOPEN = 'simcluster:compose';

function readIntent(raw: string | null): Intent | null {
	if (raw === '1') return { kind: 'new' };
	try {
		const got = JSON.parse(raw ?? '') as { kind?: unknown; uri?: unknown };
		if (got.kind === 'new') return { kind: 'new' };
		if (
			(got.kind === 'reply' || got.kind === 'quote' || got.kind === 'edit') &&
			typeof got.uri === 'string' &&
			got.uri.startsWith('at://')
		) {
			return { kind: got.kind, uri: got.uri };
		}
	} catch {
		// Not one of ours.
	}
	return null;
}

class Composer {
	/** Whether it has been opened this visit, so its code is loaded and it keeps its state. */
	wanted = $state(false);
	open = $state(false);
	intent = $state.raw<Intent>({ kind: 'new' });
	/** Goes up each time it is asked to open, so asking again for the same thing is noticed. */
	asked = $state(0);

	show(intent: Intent = { kind: 'new' }) {
		this.intent = intent;
		this.asked += 1;
		this.wanted = true;
		this.open = true;
	}

	reply(uri: string) {
		this.show({ kind: 'reply', uri });
	}

	quote(uri: string) {
		this.show({ kind: 'quote', uri });
	}

	edit(uri: string) {
		this.show({ kind: 'edit', uri });
	}

	hide() {
		this.open = false;
	}

	/** Open again, on the same thing, after coming back from the person's server. */
	comeBackTo() {
		try {
			sessionStorage.setItem(REOPEN, JSON.stringify(this.intent));
		} catch {
			// They open it themselves when they are back.
		}
	}

	/** Open it if this tab is just back from allowing posting. */
	resume() {
		let intent: Intent | null;
		try {
			intent = readIntent(sessionStorage.getItem(REOPEN));
			sessionStorage.removeItem(REOPEN);
		} catch {
			return;
		}
		if (intent) this.show(intent);
	}
}

export const composer = new Composer();
