import type { OAuthSession } from '@atproto/oauth-client-browser';
import { account } from '#lib/atproto/account.svelte.ts';
import { missingScope, XrpcError } from '#lib/atproto/xrpc.ts';
import { client } from './client.svelte.ts';
import { BLUESKY, blueskyEntry, publishBlueskyClient, readDeclaration } from './declaration.ts';
import {
	clientFromWaypoint,
	clientPlatformFromUserAgent,
	getPreferredClient,
	type ClientPreference,
	type PreferredClientsRecord
} from './preferred-clients.ts';

/**
 * The signed-in person's Aturi declaration (./declaration.ts): read when
 * they sign in and when they come back to the tab, and handed to the links
 * (`client.declared`) for this kind of device, so their Bluesky links open
 * where they declared unless they picked an app here.
 *
 * Publishing happens only when they press Publish on the Links page under
 * Settings (src/routes/settings/links). The
 * first time, their sign-in may not be allowed to write the record: they
 * go to their server to allow it, and when they come back to this tab the
 * publish they asked for is finished (`PENDING`).
 */

export type Status = 'out' | 'reading' | 'read' | 'error';
export type Publishing = 'idle' | 'publishing' | 'published' | 'failed';

/** In this tab only, while it is away allowing the permission: the app to publish once back. */
const PENDING = 'simcluster:publish-declaration';
/** How long that waits for them to come back. */
const PENDING_MS = 15 * 60_000;
/** How long a read is trusted when they come back to the tab. */
const FRESH_MS = 15_000;

function keepPending(appId: string) {
	try {
		sessionStorage.setItem(PENDING, JSON.stringify({ app: appId, at: Date.now() }));
	} catch {
		// They will press Publish again once back.
	}
}

function takePending(): string | null {
	try {
		const raw = sessionStorage.getItem(PENDING);
		sessionStorage.removeItem(PENDING);
		const kept: unknown = JSON.parse(raw ?? 'null');
		if (!kept || typeof kept !== 'object') return null;
		const { app, at } = kept as Record<string, unknown>;
		return typeof app === 'string' && typeof at === 'number' && Date.now() - at < PENDING_MS
			? app
			: null;
	} catch {
		return null;
	}
}

/** Which half of a phone-or-computer split this device takes. */
function platform() {
	if (typeof navigator === 'undefined') return undefined;
	return clientPlatformFromUserAgent(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}

class Declaration {
	/** `out` signed out; `error` when it could not be read (and nothing was read before). */
	status = $state<Status>('out');
	/** What they have declared, as far as it is known. Null when nothing is. */
	record = $state.raw<PreferredClientsRecord | null>(null);
	publishing = $state<Publishing>('idle');

	#session: OAuthSession | null = null;
	#readAt = 0;
	#reading: Promise<void> | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('focus', () => void this.refresh(FRESH_MS));
	}

	/** What they declared for Bluesky links, on every device. */
	get entry(): ClientPreference | null {
		return blueskyEntry(this.record);
	}

	/** Read the declaration of whoever is signed in now, or forget it. */
	async connect(session: OAuthSession | null) {
		if (session === this.#session) return;
		this.#session = session;
		this.record = null;
		this.#readAt = 0;
		this.publishing = 'idle';
		this.#hand();
		if (!session) {
			this.status = 'out';
			return;
		}
		this.status = 'reading';
		await this.refresh();
		if (this.#session !== session) return;
		const pending = takePending();
		// Back from allowing it: finish what they asked for, unless their server said no.
		if (pending && account.declaring !== 'no') await this.publish(pending);
	}

	/** Read it again, unless it was read in the last `within` milliseconds. */
	refresh(within = 0): Promise<void> {
		if (!this.#session) return Promise.resolve();
		if (this.#reading) return this.#reading;
		if (Date.now() - this.#readAt < within) return Promise.resolve();
		this.#reading = this.#read().finally(() => (this.#reading = null));
		return this.#reading;
	}

	async #read() {
		const session = this.#session!;
		try {
			const { record } = await readDeclaration(session, session.did);
			if (session !== this.#session) return;
			this.record = record;
			this.status = 'read';
			this.#readAt = Date.now();
			this.#hand();
		} catch (e) {
			if (session !== this.#session) return;
			console.warn('Declaration', e);
			if (this.status !== 'read') this.status = 'error';
		}
	}

	/** Give the links what this device should follow. */
	#hand() {
		client.declared = getPreferredClient(this.record, BLUESKY, { platform: platform() });
	}

	/**
	 * Publish this app, from the site's list, as the one they open Bluesky
	 * links in. When their sign-in may not, they go to their server to allow
	 * it first, and it is finished when they come back.
	 */
	async publish(appId: string) {
		const session = this.#session;
		const declared = clientFromWaypoint(appId);
		if (!session || !declared || this.publishing === 'publishing') return;
		if (account.declaring === 'no') {
			keepPending(appId);
			await account.allowDeclaring();
			return;
		}
		this.publishing = 'publishing';
		try {
			const out = await publishBlueskyClient(session, session.did, declared);
			if (session !== this.#session) return;
			this.record = out.record;
			this.status = 'read';
			this.#readAt = Date.now();
			this.#hand();
			this.publishing = 'published';
		} catch (e) {
			if (session !== this.#session) return;
			if (e instanceof XrpcError && (missingScope(e.error) || e.status === 403)) {
				// Not allowed after all: the button now says so, and asks.
				account.cannotDeclare();
				this.publishing = 'idle';
				return;
			}
			console.warn('Publish declaration', e);
			this.publishing = 'failed';
		}
	}
}

export const declaration = new Declaration();
