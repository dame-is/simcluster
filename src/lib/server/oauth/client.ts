/**
 * The site as a confidential OAuth client. Server only.
 *
 * One client per origin, and in practice one origin (http.ts, siteOrigin).
 * It signs its requests to authorization servers with the site's key
 * (keyset.ts), which is what lets them grant sign-ins that last months
 * instead of the two weeks a browser-only client gets.
 */

import {
	AtprotoHandleResolverNode,
	NodeOAuthClient,
	type HandleResolver
} from '@atproto/oauth-client-node';
import { confidentialClientMetadata } from '#lib/atproto/client-metadata.ts';
import { getKeyset } from './keyset.ts';
import { requestLock } from './lock.ts';
import { SealedSessionStore, SealedStateStore } from './stores.ts';

/** Bluesky's public API, where the browser client resolves handles too (account.svelte.ts). */
const HANDLE_FALLBACK = 'https://public.api.bsky.app';

/**
 * DNS and the handle's own domain first, then Bluesky's public API. A
 * server can ask DNS, which a browser can't, and DNS is the authority for
 * a handle. The public API covers handles that publish no TXT record and
 * whose domain doesn't answer for them.
 */
function handleResolver(): HandleResolver {
	const direct = new AtprotoHandleResolverNode();
	return {
		async resolve(handle, options) {
			try {
				const did = await direct.resolve(handle, options);
				if (did) return did;
			} catch {
				// Ask the public API instead.
			}
			const res = await fetch(
				`${HANDLE_FALLBACK}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`,
				{ signal: options?.signal ?? AbortSignal.timeout(5_000) }
			);
			if (!res.ok) return null;
			const { did } = (await res.json()) as { did?: unknown };
			return typeof did === 'string' && /^did:(plc|web):/.test(did)
				? (did as `did:plc:${string}` | `did:web:${string}`)
				: null;
		}
	};
}

type Entry = { client: NodeOAuthClient; sessionStore: SealedSessionStore };

const clients = new Map<string, Promise<Entry>>();

export function getStateStore(): SealedStateStore {
	return new SealedStateStore();
}

export function getOAuthClient(origin: string): Promise<Entry> {
	let entry = clients.get(origin);
	if (!entry) {
		entry = (async () => {
			const sessionStore = new SealedSessionStore();
			const client = new NodeOAuthClient({
				clientMetadata: confidentialClientMetadata(origin),
				keyset: await getKeyset(),
				stateStore: getStateStore(),
				sessionStore,
				requestLock,
				handleResolver: handleResolver()
			});
			return { client, sessionStore };
		})();
		clients.set(origin, entry);
		// A failure (a bad key, say) isn't kept: the next request tries again.
		entry.catch(() => clients.delete(origin));
	}
	return entry;
}

/** The public half of the key set, for /oauth/jwks.json. */
export async function getPublicJwks(origin: string) {
	return (await getOAuthClient(origin)).client.jwks;
}
