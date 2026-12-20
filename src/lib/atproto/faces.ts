/**
 * A member's face, read from their own server: the name and picture in
 * their Bluesky profile record (`app.bsky.actor.profile`, key `self`),
 * which is public and lives in their own repo.
 *
 * The rooms do not ask Bluesky's AppView about members, since that would
 * tell it who is in a members-only group (src/lib/atproto/names.svelte.ts).
 * Asking each member's own server instead tells nobody anything new: the
 * rooms already resolve each member's DID (at plc.directory, for most) and
 * pull their records from that same server.
 *
 * Pure, so it can be tested without a network.
 */

export type Face = {
	/** The name they go by, when they have set one. */
	name?: string;
	/** Their picture, small enough for a disc. */
	avatar?: string;
	/** Their picture as large as there is, for a card. */
	photo?: string;
	/** Set when they ask apps not to show them to anyone signed out. */
	signedInOnly?: true;
};

/** Where a DID's document is published, or null for a kind of DID the site does not resolve. */
export function didDocUrl(did: string): string | null {
	if (/^did:plc:[a-z2-7]{24}$/.test(did)) return `https://plc.directory/${did}`;
	const web = /^did:web:([a-zA-Z0-9.%-]+)((?::[a-zA-Z0-9._%-]+)*)$/.exec(did);
	if (!web) return null;
	const host = decodeURIComponent(web[1]);
	if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return null;
	const path = web[2]
		.split(':')
		.filter(Boolean)
		.map((part) => encodeURIComponent(decodeURIComponent(part)));
	return path.length
		? `https://${host}/${path.join('/')}/did.json`
		: `https://${host}/.well-known/did.json`;
}

/** The address of the account's own server (its PDS), from its DID document. Only https. */
export function pdsOf(doc: unknown): string | null {
	const services = (doc as { service?: unknown } | null)?.service;
	if (!Array.isArray(services)) return null;
	for (const service of services) {
		if (!service || typeof service !== 'object') continue;
		const { id, serviceEndpoint } = service as { id?: unknown; serviceEndpoint?: unknown };
		if (typeof id !== 'string' || !id.endsWith('#atproto_pds')) continue;
		if (typeof serviceEndpoint !== 'string') return null;
		try {
			const url = new URL(serviceEndpoint);
			if (url.protocol !== 'https:' || url.username || url.password) return null;
			return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
		} catch {
			return null;
		}
	}
	return null;
}

/** A CID as Bluesky's blobs carry them: base32, starting with b. */
const CID = /^b[a-z2-7]{20,100}$/;

/**
 * What a profile record offers to show. When the person asks not to be shown
 * to anyone signed out (the `!no-unauthenticated` self-label) the face says
 * so, and only a signed-in member is shown it (./faces.svelte.ts).
 */
export function faceFromProfile(pds: string, did: string, value: unknown): Face {
	if (!value || typeof value !== 'object') return {};
	const v = value as Record<string, unknown>;
	const labels = (v.labels as { values?: unknown } | undefined)?.values;
	const face: Face = {};
	if (
		Array.isArray(labels) &&
		labels.some((label) => (label as { val?: unknown })?.val === '!no-unauthenticated')
	) {
		face.signedInOnly = true;
	}
	if (typeof v.displayName === 'string') {
		const name = v.displayName.trim().slice(0, 64);
		if (name) face.name = name;
	}
	const avatar = v.avatar as { ref?: unknown; mimeType?: unknown } | undefined;
	const ref = avatar?.ref as { $link?: unknown } | undefined;
	const cid = typeof ref?.$link === 'string' ? ref.$link : null;
	if (
		cid &&
		CID.test(cid) &&
		typeof avatar?.mimeType === 'string' &&
		avatar.mimeType.startsWith('image/')
	) {
		const url = `${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${cid}`;
		face.avatar = url;
		face.photo = url;
	}
	return face;
}
