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
 * Or to share something made on the site, with the words and picture it
 * starts with, under a key of the page's own so that its draft is kept
 * apart from the rest:
 *
 *     composer.share('poem did:plc:…/3k…', 'The words', { blob, alt, width, height });
 *
 * A page that shows posts can hear what goes out, to show it at once:
 *
 *     const stop = composer.listen((sent) => { … });
 *
 * Its code, Composer.svelte and what it uses, is loaded the first time it
 * opens, so a visitor who never posts never downloads it. Drafts are kept
 * per account and per thing being written (drafts.ts).
 */

import type { Posted } from './post.ts';

/** A picture a share starts with, already small enough to post (prepareImage in ./images.ts). */
export type SharedPicture = { blob: Blob; alt: string; width: number; height: number };

export type Intent =
	| { kind: 'new' }
	| { kind: 'reply'; uri: string }
	| { kind: 'quote'; uri: string }
	| { kind: 'edit'; uri: string }
	| { kind: 'share'; key: string; text: string; picture?: SharedPicture };

/**
 * What went out from the composer: a post or thread (with what it was
 * written for), an edit, or posts deleted from its panel after posting.
 */
export type Sent =
	| { kind: 'posted'; intent: Intent; posts: Posted[] }
	| { kind: 'edited'; post: Posted }
	| { kind: 'deleted'; uris: string[] };

/** The draft slot an intent writes to. */
export const slotOf = (intent: Intent) =>
	intent.kind === 'new'
		? 'new'
		: intent.kind === 'share'
			? `share ${intent.key}`
			: `${intent.kind} ${intent.uri}`;

/** Set in this tab while away allowing posting: open the composer on the way back. */
const REOPEN = 'simcluster:compose';

/** How long a share's key and starting words can be, read back from this tab. */
const SHARE_KEY = 300;
const SHARE_TEXT = 3000;

/**
 * What of an intent is kept in the tab while away. A share's picture is
 * not: by then it is in the share's draft (./drafts.ts), which the
 * composer opens before it looks at what the share started with.
 */
function keepable(intent: Intent): Intent {
	if (intent.kind !== 'share') return intent;
	const { picture: _, ...rest } = intent;
	return rest;
}

function readIntent(raw: string | null): Intent | null {
	if (raw === '1') return { kind: 'new' };
	try {
		const got = JSON.parse(raw ?? '') as {
			kind?: unknown;
			uri?: unknown;
			key?: unknown;
			text?: unknown;
		};
		if (got.kind === 'new') return { kind: 'new' };
		if (
			got.kind === 'share' &&
			typeof got.key === 'string' &&
			got.key.length <= SHARE_KEY &&
			typeof got.text === 'string' &&
			got.text.length <= SHARE_TEXT
		) {
			return { kind: 'share', key: got.key, text: got.text };
		}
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
	#heard = new Set<(sent: Sent) => void>();

	/** Hear what goes out from here from now on. Gives back a function that stops. */
	listen(hear: (sent: Sent) => void): () => void {
		this.#heard.add(hear);
		return () => void this.#heard.delete(hear);
	}

	/** Composer.svelte says what went out. */
	tell(sent: Sent) {
		for (const hear of this.#heard) {
			try {
				hear(sent);
			} catch (e) {
				console.warn('Composer: a listener failed', e);
			}
		}
	}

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

	/** Open on a post that starts with these words and picture, kept as a draft under `key`. */
	share(key: string, text: string, picture?: SharedPicture) {
		this.show({ kind: 'share', key, text, picture });
	}

	hide() {
		this.open = false;
	}

	/** Open again, on the same thing, after coming back from the person's server. */
	comeBackTo() {
		try {
			sessionStorage.setItem(REOPEN, JSON.stringify(keepable(this.intent)));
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
