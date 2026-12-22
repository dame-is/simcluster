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

import {
	askDns,
	didDocUrl,
	dnsAnswers,
	getDoc,
	publicHost,
	textOf,
	type FetchJson
} from '../net.ts';

/** The handle a DID document claims: the first `at://` name in alsoKnownAs. */
export function claimedHandle(doc: unknown): string | null {
	const aka = (doc as { alsoKnownAs?: unknown })?.alsoKnownAs;
	if (!Array.isArray(aka)) return null;
	const first = aka.find((a): a is string => typeof a === 'string' && a.startsWith('at://'));
	if (!first) return null;
	const handle = first.slice('at://'.length).toLowerCase();
	return publicHost(handle) ? handle : null;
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
		if (!(await dnsAnswers(new URL(url).hostname))) return null;
		const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
		if (!res.ok) return null;
		return await textOf(res, 2048);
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
	if (!publicHost(handle)) return false;
	const txt = deps.txt ?? ((name) => askDns((dns) => dns.resolveTxt(name)));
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
	const { status, body } = await (deps.get ?? getDoc)(url);
	if (status !== 200 || body?.id !== did) return null;
	const handle = claimedHandle(body);
	if (!handle) return null;
	return (await handleNames(handle, did, deps)) ? handle : null;
}
