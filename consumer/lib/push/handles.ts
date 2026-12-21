/**
 * What to call someone in a push from the rooms (docs/push.md): their
 * handle, but only one that is really theirs. A DID document can claim any
 * handle, so the claim is taken only when the handle names the same DID
 * back, the two ways atproto allows: a DNS TXT record at `_atproto.<handle>`
 * saying `did=<their DID>`, or `https://<handle>/.well-known/atproto-did`
 * answering with it (https://atproto.com/specs/handle).
 *
 * Done here rather than by asking Bluesky's AppView, which checks handles
 * too, so as not to tell Bluesky who is writing in a members-only group.
 */

import { resolveTxt } from 'node:dns/promises';
import { didDocUrl, getJson, type FetchJson } from '../net.ts';

/** Top-level domains that never name a public host. */
const PRIVATE_TLDS = new Set([
	'local',
	'localhost',
	'internal',
	'arpa',
	'test',
	'invalid',
	'example',
	'lan',
	'home'
]);

/** Whether a handle is shaped like a public domain name: no IP addresses, no names only a local network has. */
export function publicHandle(handle: string): boolean {
	if (handle.length > 253) return false;
	if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/.test(handle))
		return false;
	return !PRIVATE_TLDS.has(handle.slice(handle.lastIndexOf('.') + 1));
}

/** The handle a DID document claims: the first `at://` name in alsoKnownAs. */
export function claimedHandle(doc: unknown): string | null {
	const aka = (doc as { alsoKnownAs?: unknown })?.alsoKnownAs;
	if (!Array.isArray(aka)) return null;
	const first = aka.find((a): a is string => typeof a === 'string' && a.startsWith('at://'));
	if (!first) return null;
	const handle = first.slice('at://'.length).toLowerCase();
	return publicHandle(handle) ? handle : null;
}

export type HandleDeps = {
	get?: FetchJson;
	/** DNS TXT records for a name, as node:dns gives them. */
	txt?: (name: string) => Promise<string[][]>;
	/** The body of an HTTPS GET, or null. */
	text?: (url: string) => Promise<string | null>;
};

async function httpsText(url: string): Promise<string | null> {
	try {
		const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
		if (!res.ok) return null;
		return (await res.text()).slice(0, 2048);
	} catch {
		return null;
	}
}

/** Whether `handle` names `did` back, by DNS or HTTPS. */
export async function handleNames(
	handle: string,
	did: string,
	deps: HandleDeps = {}
): Promise<boolean> {
	if (!publicHandle(handle)) return false;
	const txt = deps.txt ?? resolveTxt;
	try {
		const records = await txt(`_atproto.${handle}`);
		const said = records.map((r) => r.join('')).filter((r) => r.startsWith('did='));
		if (said.length === 1) return said[0] === `did=${did}`;
	} catch {
		// No record, or DNS couldn't answer: try HTTPS.
	}
	const body = await (deps.text ?? httpsText)(`https://${handle}/.well-known/atproto-did`);
	return body?.trim() === did;
}

/** The DID's handle, if its document claims one and the handle names it back; null otherwise. */
export async function verifiedHandle(
	did: string,
	plc?: string,
	deps: HandleDeps = {}
): Promise<string | null> {
	const url = didDocUrl(did, plc);
	if (!url) return null;
	const { status, body } = await (deps.get ?? getJson)(url);
	if (status !== 200 || body?.id !== did) return null;
	const handle = claimedHandle(body);
	if (!handle) return null;
	return (await handleNames(handle, did, deps)) ? handle : null;
}
