/**
 * What the person signed in has chosen on Bluesky about adult content and
 * other pictures with a warning, so the Feed, Photos and redth.at can do the
 * same here. labels.ts decides what the choices mean; this reads them.
 *
 * They are private, so they are read as the person, through their own server
 * (`app.bsky.actor.getPreferences`), and only once they have allowed it
 * (LABEL_PREFS_SCOPES in src/lib/atproto/config.ts), which the Content
 * warnings page in Settings asks for (src/routes/settings/warnings). The answer holds the rest of their Bluesky settings too.
 * `choicesFrom` takes the two kinds it needs and the rest is dropped.
 *
 * The choices are held for the visit and never kept in the browser, which
 * other people may use. They are read again when the page is looked at after
 * a while away, since that is how someone comes back from changing them on
 * Bluesky. The site only reads them; changing them is done on Bluesky.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { account } from '#lib/atproto/account.svelte.ts';
import { LABEL_PREFS_METHOD } from '#lib/atproto/config.ts';
import { missingScope, XrpcError } from '#lib/atproto/xrpc.ts';
import { ask } from '#lib/feed/appview.ts';
import { choicesFrom, type Choices, type Viewer } from './labels.ts';

/** How long a read is trusted before looking at the page again reads anew. */
const FRESH_MS = 30_000;
const TIMEOUT_MS = 10_000;
/** How long to wait for what the sign-in was granted to be read, while it isn't known (src/lib/blocks does the same). */
const SETTLE_MS = 1500;

/**
 * How reading them is going. `off`: signed out, or not allowed. `error`: the
 * last try failed, and it is tried again when the page is next looked at.
 */
export type ChoicesStatus = 'off' | 'reading' | 'read' | 'error';

class LabelChoices {
	/** What they chose; null until it is read, and while it isn't allowed. */
	choices = $state.raw<Choices | null>(null);
	status = $state<ChoicesStatus>('off');

	#session: OAuthSession | null = null;
	/** Counts who is signed in and whether it is allowed, so a read for someone before lands nowhere. */
	#gen = 0;
	#busy = false;
	#at = 0;
	#listening = false;

	/** Who is looking, for the rules in labels.ts. */
	get viewer(): Viewer {
		return { did: account.did, choices: this.choices };
	}

	/** Read them for whoever is signed in, when `allowed`: they haven't said no. Called when either changes. */
	keep(session: OAuthSession | null, allowed: boolean) {
		const next = allowed ? session : null;
		if (next === this.#session) return;
		this.#gen++;
		this.#session = next;
		this.#busy = false;
		this.#at = 0;
		this.choices = null;
		this.status = 'off';
		if (!next) return;
		if (!this.#listening && typeof document !== 'undefined') {
			this.#listening = true;
			document.addEventListener('visibilitychange', () => this.#look());
		}
		void this.#read();
	}

	#look() {
		if (document.visibilityState === 'visible' && Date.now() - this.#at > FRESH_MS)
			void this.#read();
	}

	async #read() {
		const session = this.#session;
		const gen = this.#gen;
		if (!session || this.#busy) return;
		this.#busy = true;
		if (this.status !== 'read') this.status = 'reading';
		try {
			if (account.readingLabelPrefs === 'unknown') {
				await new Promise((done) => setTimeout(done, SETTLE_MS));
				// Refused meanwhile: `keep` has been told, and has moved on.
				if (gen !== this.#gen) return;
			}
			const answer = await ask(
				{ session },
				LABEL_PREFS_METHOD,
				{},
				AbortSignal.timeout(TIMEOUT_MS)
			);
			if (gen !== this.#gen) return;
			this.choices = choicesFrom(answer);
			this.status = 'read';
			this.#at = Date.now();
		} catch (e) {
			if (gen !== this.#gen) return;
			console.warn('Label choices', e);
			// What was read before still holds; without it, everything labelled stays covered.
			this.status = this.choices ? 'read' : 'error';
			// Not allowed after all: the Content warnings page in Settings now says so, and offers to allow it.
			if (e instanceof XrpcError && missingScope(e.error)) account.cannotReadLabelPrefs();
		} finally {
			if (gen === this.#gen) this.#busy = false;
		}
	}
}

export const labelChoices = new LabelChoices();
