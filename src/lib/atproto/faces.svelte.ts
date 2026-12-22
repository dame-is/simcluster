import { SvelteMap } from 'svelte/reactivity';
import { profiles, shown, thumb } from '#lib/directory/profiles.svelte.ts';
import { account } from './account.svelte.ts';
import { faceFromProfile, type Face } from './faces.ts';
import { known } from './known.svelte.ts';
import { serverOf } from './servers.ts';

/**
 * Members' faces, for their discs and cards: from the Bluesky profile this
 * browser already has when it has one (yours, and anyone the Directory or
 * the Map has shown), and otherwise from each member's own server
 * (./faces.ts says why not Bluesky's AppView). Each is read once a visit,
 * and only for someone the page is showing. Until it has been, the face
 * they had on the last visit stands in (./known.svelte.ts).
 *
 * Someone who asks apps not to show them to anyone signed out (Bluesky's
 * `!no-unauthenticated` label) has their face shown to signed-in members,
 * as the Feed's side does, and not to anyone else.
 */

export type { Face };

/** Faces read from members' own servers. `null`: there is nothing to show. */
const read = new SvelteMap<string, Face | null>();
const asked = new Set<string>();
const queue: string[] = [];
let flying = 0;
/** How many members are read at once. */
const LANES = 6;
const TIMEOUT_MS = 10_000;
/** Faces read and not shown yet, and how long they are gathered: each showing goes through all the rooms hold again. */
const landed = new Map<string, Face | null>();
const GATHER_MS = 100;

/** A member's face, as far as it is known. Undefined until it is, or when there is none to show. */
export function faceFor(did: string): Face | undefined {
	const signedIn = account.status === 'in';
	if (profiles.has(did)) {
		// Bluesky's answer stands, including when it says there is nothing to show.
		const raw = profiles.get(did);
		const profile = signedIn ? raw : shown(raw);
		if (!profile) return undefined;
		return {
			name: profile.displayName?.trim().slice(0, 64) || undefined,
			avatar: thumb(profile.avatar),
			photo: profile.avatar
		};
	}
	const face = (read.has(did) ? read.get(did) : known.face(did)) ?? undefined;
	return face && (signedIn || !face.signedInOnly) ? face : undefined;
}

/** Read the faces of these members, if they have not been read and are not known already. */
export function wantFaces(dids: readonly string[]) {
	for (const did of dids) {
		if (!did || asked.has(did) || profiles.has(did)) continue;
		asked.add(did);
		queue.push(did);
	}
	pump();
}

function pump() {
	while (flying < LANES && queue.length) {
		flying++;
		void readOne(queue.shift()!).finally(() => {
			flying--;
			pump();
		});
	}
}

async function json(url: string): Promise<unknown> {
	const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!res.ok) throw Object.assign(new Error(`${res.status}`), { status: res.status });
	return res.json();
}

function learn(did: string, face: Face | null) {
	known.learnFace(did, face);
	if (!landed.size) setTimeout(show, GATHER_MS);
	landed.set(did, face);
}

function show() {
	for (const [did, face] of landed) read.set(did, face);
	landed.clear();
}

async function readOne(did: string) {
	try {
		const pds = await serverOf(did);
		if (!pds) return;
		const params = new URLSearchParams({
			repo: did,
			collection: 'app.bsky.actor.profile',
			rkey: 'self'
		});
		const body = (await json(`${pds}/xrpc/com.atproto.repo.getRecord?${params}`)) as {
			value?: unknown;
		};
		learn(did, faceFromProfile(pds, did, body?.value));
	} catch (e) {
		// No profile record (a 400 RecordNotFound) means nothing to show; anything else is left
		// unknown, and their initials (or their face from the last visit) stand in, without asking again
		// this visit.
		if ((e as { status?: number }).status === 400) learn(did, null);
	}
}
