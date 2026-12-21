/**
 * The two stores the OAuth library writes through. Server only.
 *
 * Both hold secrets: the session store a person's access and refresh
 * tokens, the state store the private key a sign-in under way will bind
 * its tokens to. Both are sealed (crypto.ts) before they reach the database.
 */

import type {
	NodeSavedSession,
	NodeSavedSessionStore,
	NodeSavedState,
	NodeSavedStateStore
} from '@atproto/oauth-client-node';
import { isPart, type Part } from '#lib/atproto/backend.ts';
import { open, seal } from './crypto.ts';
import { requireConfig } from './env.ts';
import { getStore, TABLE } from './store.ts';

/** How long a sign-in may take at the person's server before it is given up. */
export const STATE_TTL_MS = 10 * 60_000;

/**
 * What the site carries through a sign-in, in the library's `state`.
 *
 * `flow` ties the sign-in to the browser that started it. The library keys
 * its state on a random value alone, and hands a session to whoever comes
 * back with a matching code. That is safe when the state lives in the
 * visitor's own browser, and not once it is in a table every visitor
 * shares: someone could finish a sign-in to their own account and send a
 * visitor's browser to the callback, signing the visitor in as them. So
 * the callback checks `flow` against a cookie set when the sign-in began,
 * before it trades the code for tokens.
 */
export type AppState = {
	flow: string;
	/** A path on the site to come back to. */
	return: string;
	/** What was asked for on top of signing in (src/lib/atproto/backend.ts). */
	parts: Part[];
};

export function parseAppState(raw: string | null | undefined): AppState | null {
	if (!raw) return null;
	try {
		const value = JSON.parse(raw) as Partial<AppState>;
		if (typeof value.flow !== 'string' || !value.flow) return null;
		if (typeof value.return !== 'string') return null;
		return {
			flow: value.flow,
			return: value.return,
			parts: Array.isArray(value.parts) ? value.parts.filter(isPart) : []
		};
	} catch {
		return null;
	}
}

/** The state of sign-ins under way, gone after ten minutes. */
export class SealedStateStore implements NodeSavedStateStore {
	async get(key: string): Promise<NodeSavedState | undefined> {
		const row = await getStore().selectOne(TABLE.oauthState, { key }, 'state_data,expires_at');
		if (!row) return undefined;
		if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
			await this.del(key);
			return undefined;
		}
		return open<NodeSavedState>(row.state_data, requireConfig().sessionEncKey);
	}

	async set(key: string, value: NodeSavedState): Promise<void> {
		await getStore().upsert(
			TABLE.oauthState,
			{
				key,
				state_data: seal(value, requireConfig().sessionEncKey),
				expires_at: new Date(Date.now() + STATE_TTL_MS).toISOString()
			},
			'key'
		);
	}

	async del(key: string): Promise<void> {
		await getStore().remove(TABLE.oauthState, { key });
	}

	/**
	 * The site's state for a sign-in, read before the library takes the row.
	 * The callback needs it first: it holds the `flow` to check, and checking
	 * after the code is traded would be too late. It is also where a failed
	 * sign-in learns which page to go back to.
	 */
	async peekAppState(key: string): Promise<AppState | null> {
		return parseAppState((await this.get(key))?.appState);
	}
}

/**
 * A person's tokens, one row for each account.
 *
 * `del()` does nothing, on purpose. The library deletes a session on any
 * failure to refresh it, including passing ones: losing a race with another
 * server instance, a slow start. That would sign someone out for good when
 * another instance may have refreshed their tokens a moment before. So the
 * library's deletes are ignored, and a session is deleted only by
 * `forceDelete()`: when the person signs out, or when their server has said
 * outright that the tokens are no good (src/routes/api/oauth/xrpc). A
 * missing row therefore always means someone meant it.
 */
export class SealedSessionStore implements NodeSavedSessionStore {
	async get(sub: string): Promise<NodeSavedSession | undefined> {
		const row = await getStore().selectOne(TABLE.oauthSessions, { sub }, 'session_data');
		if (!row) return undefined;
		return open<NodeSavedSession>(row.session_data, requireConfig().sessionEncKey);
	}

	async set(sub: string, value: NodeSavedSession): Promise<void> {
		const tokens = (value as { tokenSet?: { scope?: string; aud?: string; iss?: string } })
			.tokenSet;
		await getStore().upsert(
			TABLE.oauthSessions,
			{
				sub,
				session_data: seal(value, requireConfig().sessionEncKey),
				// Kept unsealed beside the tokens, so /api/oauth/session can say what
				// was granted from one row, with no refresh and no trip to their server.
				granted_scope: tokens?.scope ?? null,
				pds: tokens?.aud ?? null,
				issuer: tokens?.iss ?? null,
				updated_at: new Date().toISOString()
			},
			'sub'
		);
	}

	async del(sub: string): Promise<void> {
		void sub;
	}

	async forceDelete(sub: string): Promise<void> {
		await getStore().remove(TABLE.oauthSessions, { sub });
	}
}
