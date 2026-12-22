/**
 * Accounts whose handle or name starts with what someone is typing, for the
 * sign-in box: Bluesky's public search, the same one bsky.app uses before
 * anyone signs in. It sees what is typed there, a little at a time, so it is
 * asked only after a pause and only for two letters or more. Accounts that
 * have never used Bluesky can still sign in: the search just won't list them.
 */

import { PUBLIC_APPVIEW } from './config.ts';

export type Suggestion = { did: string; handle: string; name?: string; avatar?: string };

/** Up to five accounts for what has been typed, or none. Never throws. */
export async function suggest(term: string, signal?: AbortSignal): Promise<Suggestion[]> {
	const q = term.trim().replace(/^@+/, '');
	if (q.length < 2 || q.startsWith('did:') || /\s/.test(q)) return [];
	try {
		const params = new URLSearchParams({ q, limit: '5' });
		const res = await fetch(
			`${PUBLIC_APPVIEW}/xrpc/app.bsky.actor.searchActorsTypeahead?${params}`,
			{ signal }
		);
		if (!res.ok) return [];
		const data = (await res.json()) as { actors?: unknown };
		return (Array.isArray(data.actors) ? data.actors : []).flatMap((actor) => {
			const a = actor as Record<string, unknown>;
			if (typeof a.did !== 'string' || typeof a.handle !== 'string') return [];
			if (a.handle === 'handle.invalid') return [];
			// Someone who asks not to be shown to signed-out visitors is left out.
			const labels = Array.isArray(a.labels) ? (a.labels as { val?: unknown }[]) : [];
			if (labels.some((l) => l.val === '!no-unauthenticated')) return [];
			return [
				{
					did: a.did,
					handle: a.handle,
					name:
						typeof a.displayName === 'string' && a.displayName.trim()
							? a.displayName.trim()
							: undefined,
					avatar: typeof a.avatar === 'string' ? a.avatar : undefined
				}
			];
		});
	} catch {
		return [];
	}
}
