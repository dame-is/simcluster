import type { OAuthSession } from '@atproto/oauth-client-browser';
import { account } from '#lib/atproto/account.svelte.ts';
import { missingScope, XrpcError } from '#lib/atproto/xrpc.ts';
import { optIn, optOut, readOptout } from './optout.ts';

/**
 * The signed-in person's Crossings opt-out (./optout.ts), for the button on
 * the Crossings page: read when the page connects it, and written only when
 * they press the button. The first time, their sign-in may not be allowed
 * to write the record: they go to their server to allow it, and when they
 * come back to this tab what they asked for is finished (`PENDING`).
 */

export type Status = 'signed-out' | 'reading' | 'read' | 'error';

/** In this tab only, while it is away allowing the permission: whether to opt out or back in once back. */
const PENDING = 'simcluster:crossings-optout';
const PENDING_MS = 15 * 60_000;

function keepPending(out: boolean) {
	try {
		sessionStorage.setItem(PENDING, JSON.stringify({ out, at: Date.now() }));
	} catch {
		// They will press the button again once back.
	}
}

function takePending(): boolean | null {
	try {
		const raw = sessionStorage.getItem(PENDING);
		sessionStorage.removeItem(PENDING);
		const kept: unknown = JSON.parse(raw ?? 'null');
		if (!kept || typeof kept !== 'object') return null;
		const { out, at } = kept as Record<string, unknown>;
		return typeof out === 'boolean' && typeof at === 'number' && Date.now() - at < PENDING_MS
			? out
			: null;
	} catch {
		return null;
	}
}

class Optout {
	status = $state<Status>('signed-out');
	/** Whether they are opted out, as far as their own repo says. */
	out = $state(false);
	/** When they opted out, when the record says. */
	since = $state<number | null>(null);
	busy = $state(false);
	/** True when the last press didn't go through, for a reason other than permission. */
	failed = $state(false);

	#session: OAuthSession | null = null;

	/** Read the opt-out of whoever is signed in now, or forget it. */
	async connect(session: OAuthSession | null) {
		if (session === this.#session) return;
		this.#session = session;
		this.out = false;
		this.since = null;
		this.busy = false;
		this.failed = false;
		if (!session) {
			this.status = 'signed-out';
			return;
		}
		this.status = 'reading';
		try {
			const read = await readOptout(session, session.did);
			if (session !== this.#session) return;
			this.out = read.out;
			this.since = read.since;
			this.status = 'read';
		} catch (e) {
			if (session !== this.#session) return;
			console.warn('Crossings opt-out', e);
			this.status = 'error';
			return;
		}
		const pending = takePending();
		// Back from allowing it: finish what they asked for, unless their server said no.
		if (pending !== null && pending !== this.out && account.optingOut !== 'no') {
			await this.set(pending);
		}
	}

	/** Opt out (`true`) or back in (`false`). */
	async set(out: boolean) {
		const session = this.#session;
		if (!session || this.busy || this.status !== 'read') return;
		if (account.optingOut === 'no') {
			keepPending(out);
			await account.allowOptingOut();
			return;
		}
		this.busy = true;
		this.failed = false;
		try {
			if (out) await optOut(session, session.did);
			else await optIn(session, session.did);
			if (session !== this.#session) return;
			this.out = out;
			this.since = out ? Date.now() : null;
		} catch (e) {
			if (session !== this.#session) return;
			if (e instanceof XrpcError && (missingScope(e.error) || e.status === 403)) {
				// Not allowed after all: the button now says so, and asks.
				account.cannotOptOut();
				return;
			}
			console.warn('Crossings opt-out', e);
			this.failed = true;
		} finally {
			if (session === this.#session) this.busy = false;
		}
	}
}

export const optout = new Optout();
