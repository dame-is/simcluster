/*
 * Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd:
 * useProfiles in src/components/explore/network/NetworkSide.tsx and profilesFor
 * in src/utils/atproto/graphData.ts). Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.
 */

import { SvelteMap } from 'svelte/reactivity';

export type Profile = { did: string; handle?: string; displayName?: string; avatar?: string };

/** Bluesky's public AppView: profiles for anyone, signed out. */
const APPVIEW = 'https://public.api.bsky.app';

/**
 * Names and avatars for the accounts whose details are open. The graph file
 * holds handles alone, as they were when it was gathered; this is the one
 * live read the map makes, and only for the one or two accounts being
 * looked at. Kept for the visit, so an account is asked about once.
 */
export const profiles = new SvelteMap<string, Profile>();

/** Ask for the profiles not yet known. Returns what stops the request, for an effect to hand back. */
export function wantProfiles(dids: readonly string[]): () => void {
	const missing = dids.filter((did) => did && !profiles.has(did));
	if (!missing.length) return () => undefined;
	const controller = new AbortController();
	const params = new URLSearchParams();
	for (const did of missing.slice(0, 25)) params.append('actors', did);
	fetch(`${APPVIEW}/xrpc/app.bsky.actor.getProfiles?${params}`, { signal: controller.signal })
		.then((res) => (res.ok ? res.json() : null))
		.then((data: { profiles?: Profile[] } | null) => {
			for (const profile of data?.profiles ?? []) profiles.set(profile.did, profile);
		})
		// The panel shows the handle from the file when the read fails.
		.catch(() => undefined);
	return () => controller.abort();
}

/** An avatar's small rendition. */
export const thumb = (url?: string) => url?.replace('/img/avatar/', '/img/avatar_thumbnail/');
