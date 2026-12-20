/**
 * What a link in a post will become: a card, or an embedded record (a post,
 * feed, list or starter pack), fetched once per link and shared by every post
 * in the composer. One that could not be made is asked again the next time
 * the link comes up.
 */

import type { Target } from './embed.ts';
import { fetchCard, fetchRecord, type Card, type Embeddable } from './remote.ts';

export type Loaded = { kind: 'card'; card: Card } | { kind: 'record'; record: Embeddable } | null;

const loads = new Map<string, Promise<Loaded>>();

export const isLoaded = (uri: string) => loads.has(uri);

export function loadTarget(target: Target): Promise<Loaded> {
	let loading = loads.get(target.uri);
	if (!loading) {
		loading =
			target.kind === 'record'
				? fetchRecord(target.link).then((record) =>
						record ? { kind: 'record' as const, record } : null
					)
				: fetchCard(target.uri).then((card) => (card ? { kind: 'card' as const, card } : null));
		loading = loading.catch(() => null);
		loads.set(target.uri, loading);
		void loading.then((got) => {
			if (!got) loads.delete(target.uri);
		});
	}
	return loading;
}
