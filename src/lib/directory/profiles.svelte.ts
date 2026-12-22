import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { PUBLIC_APPVIEW } from '#lib/atproto/config.ts';

/**
 * Bluesky profiles, read live from Bluesky's public AppView the way a
 * signed-out visitor to bsky.app would get them. The graph file only knows
 * handles as they were on the day it was read; the name a person goes by,
 * their picture and their bio are theirs to change, so they are asked for
 * each visit rather than copied into this repository.
 */

/** The most accounts one getProfiles call takes. */
const BATCH = 25;
/** How many calls are in the air at once. */
const LANES = 2;

export type ProfileLink = { url: string; title?: string };

export type Profile = {
	did: string;
	handle: string;
	displayName?: string;
	pronouns?: string;
	description?: string;
	avatar?: string;
	banner?: string;
	createdAt?: string;
	followersCount?: number;
	followsCount?: number;
	postsCount?: number;
	labels?: { val: string }[];
	links?: ProfileLink[];
};

/** Each account asked about, by DID. `null`: Bluesky has no profile for it (deleted, deactivated or taken down). */
export const profiles = new SvelteMap<string, Profile | null>();
/** Accounts whose read failed, so a page can say so and offer to try again. */
export const failed = new SvelteSet<string>();

const asked = new Set<string>();
const queue: string[] = [];
let flying = 0;

/** Ask for the profiles not asked for yet. They arrive in `profiles`. */
export function wantProfiles(dids: readonly string[]) {
	for (const did of dids) {
		if (!did || asked.has(did)) continue;
		asked.add(did);
		failed.delete(did);
		queue.push(did);
	}
	pump();
}

/**
 * Whether an account's profile is still on its way: asked for, and neither
 * back nor given up on. Until it is, a page shows a bone where the name and
 * the picture will be.
 */
export const unread = (did: string) => !profiles.has(did) && !failed.has(did);

/** Ask again for an account whose read failed. */
export function retryProfile(did: string) {
	asked.delete(did);
	wantProfiles([did]);
}

function pump() {
	while (flying < LANES && queue.length) {
		flying++;
		read(queue.splice(0, BATCH)).finally(() => {
			flying--;
			pump();
		});
	}
}

async function read(batch: string[]) {
	try {
		const params = new URLSearchParams(batch.map((did) => ['actors', did]));
		const res = await fetch(`${PUBLIC_APPVIEW}/xrpc/app.bsky.actor.getProfiles?${params}`);
		if (!res.ok) throw new Error(String(res.status));
		const data = (await res.json()) as { profiles?: Profile[] };
		const got = new Map((data.profiles ?? []).map((profile) => [profile.did, profile]));
		for (const did of batch) profiles.set(did, got.get(did) ?? null);
	} catch {
		// Leave them unknown: the page shows the handle from the file, and may ask again.
		for (const did of batch) {
			asked.delete(did);
			failed.add(did);
		}
	}
}

/**
 * Some people ask apps not to show their account to anyone signed out
 * (Bluesky's "discourage apps from showing my account to logged-out users",
 * the `!no-unauthenticated` label). Nobody is signed in here, so for them
 * this site shows the handle and a link, and nothing else.
 */
export const asksForPrivacy = (profile: Profile | null | undefined) =>
	!!profile?.labels?.some((label) => label.val === '!no-unauthenticated');

/** What to show of a profile: nothing when it is missing or asks not to be shown. */
export const shown = (profile: Profile | null | undefined) =>
	profile && !asksForPrivacy(profile) ? profile : undefined;

/** An avatar's small rendition, for lists. */
export const thumb = (url?: string) => url?.replace('/img/avatar/', '/img/avatar_thumbnail/');
