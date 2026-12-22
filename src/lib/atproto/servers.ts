/**
 * Where an account's own server (its PDS) is, from its DID document: read
 * once a visit for each account, and shared by everything that reads
 * records straight from an account's server (announcements, blocks, faces,
 * the Listening room, BiskBot's builds), so the DID document is fetched
 * once. The spaces find servers their own way (./resolver.ts), and pass on
 * what they find.
 */

import { didDocUrl, pdsOf } from './faces.ts';

const TIMEOUT_MS = 10_000;

const servers = new Map<string, Promise<string | null>>();

/** An account's server, or null when it can't be found. One that can't be found is looked for again next time. */
export function serverOf(did: string): Promise<string | null> {
	let found = servers.get(did);
	if (!found) {
		const url = didDocUrl(did);
		found = url
			? fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) })
					.then((res) => (res.ok ? res.json() : null))
					.then(pdsOf)
					.catch(() => null)
			: Promise.resolve(null);
		servers.set(did, found);
		void found.then((pds) => (pds ? null : servers.delete(did)));
	}
	return found;
}

/** Take an account's server from a DID document already read, so it is not fetched again. */
export function learnServer(did: string, pds: string | null) {
	if (pds) servers.set(did, Promise.resolve(pds));
}
