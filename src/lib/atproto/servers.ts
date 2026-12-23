/**
 * Where an account's own server (its PDS) is, from its DID document: read
 * once a visit for each account, and shared by everything that reads
 * records straight from there.
 *
 * The group's spaces read the same documents, for a member's server and for
 * the key their repo is signed with (./resolver.ts). Once the spaces are
 * loaded, a lookup here goes through theirs (`lookUpWith`), so that a member
 * is looked up once whichever asks first, and the two asking at the same
 * moment share the one request. What the spaces find by themselves they pass
 * on (`learnServer`).
 */

import { didDocUrl, pdsOf } from './faces.ts';
import { lanes } from './lanes.ts';

const TIMEOUT_MS = 10_000;
/** How many accounts are looked up at once, ahead of being read (`warmServers`): one small request each, all to the same directory. */
const WARM = 24;

const servers = new Map<string, Promise<string | null>>();

/** How the spaces read a DID document, once they are loaded. */
type Lookup = (did: string, signal: AbortSignal) => Promise<unknown>;
let through: Lookup | null = null;

/** From here on, DID documents are read this way: the spaces' own, which keeps what it reads. */
export function lookUpWith(lookup: Lookup | null) {
	through = lookup;
}

async function read(did: string): Promise<unknown> {
	// Either way, only for the kinds of DID the site resolves.
	const url = didDocUrl(did);
	if (!url) return null;
	const signal = AbortSignal.timeout(TIMEOUT_MS);
	if (through) return through(did, signal);
	const res = await fetch(url, { credentials: 'omit', signal });
	return res.ok ? res.json() : null;
}

/** An account's server, or null when it can't be found. One that can't be found is looked for again next time. */
export function serverOf(did: string): Promise<string | null> {
	let found = servers.get(did);
	if (!found) {
		found = read(did)
			.then(pdsOf)
			.catch(() => null);
		servers.set(did, found);
		const asked = found;
		// Unless the spaces have found it meanwhile.
		void asked.then((pds) => (pds || servers.get(did) !== asked ? null : servers.delete(did)));
	}
	return found;
}

export function learnServer(did: string, pds: string | null) {
	if (pds) servers.set(did, Promise.resolve(pds));
}

/**
 * Look these accounts' servers up before anything is read from them, a good
 * many at once: whatever reads each one's records, a few members at a time,
 * then waits for one answer from each and not two.
 */
export function warmServers(dids: readonly string[]): Promise<void> {
	return lanes(dids, serverOf, WARM);
}
