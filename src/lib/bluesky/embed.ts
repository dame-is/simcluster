/**
 * What a post carries under its text. A post holds one embed, and here it
 * comes from the first link in the text that the writer has not turned
 * down: a link to a Bluesky post quotes that post, and any other link gets a
 * card (its page's title, description and picture). Taking the card away
 * passes to the next link, if there is one.
 *
 * Pure: no requests.
 */

import type { Span } from './richtext.ts';

/** A post on Bluesky, as its address names it: the account (handle or DID) and the record key. */
export type PostLink = { actor: string; rkey: string };

const ACTOR = /^(did:[a-z]+:[a-zA-Z0-9._:%-]+|[a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+)$/;
const RKEY = /^[a-zA-Z0-9._:~-]{1,512}$/;

/** The post a bsky.app address points to, or null when it is not one. */
export function postLink(uri: string): PostLink | null {
	let url: URL;
	try {
		url = new URL(uri);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' || !['bsky.app', 'www.bsky.app'].includes(url.hostname)) {
		return null;
	}
	const [profile, actor, post, rkey, ...rest] = url.pathname.split('/').filter(Boolean);
	if (profile !== 'profile' || post !== 'post' || rest.length) return null;
	const who = decodeURIComponent(actor ?? '');
	if (!ACTOR.test(who) || !RKEY.test(rkey ?? '')) return null;
	return { actor: who, rkey };
}

export type Target = { kind: 'quote'; uri: string; post: PostLink } | { kind: 'card'; uri: string };

/** What the post's embed should be for, from the links in its text, or null for none. */
export function target(spans: readonly Span[], dismissed: ReadonlySet<string>): Target | null {
	for (const span of spans) {
		if (span.kind !== 'link' || dismissed.has(span.uri)) continue;
		const post = postLink(span.uri);
		return post ? { kind: 'quote', uri: span.uri, post } : { kind: 'card', uri: span.uri };
	}
	return null;
}

/** An uploaded picture, as the record holds it. */
export type BlobRef = {
	$type: 'blob';
	ref: { $link: string };
	mimeType: string;
	size: number;
};

export type ExternalEmbed = {
	$type: 'app.bsky.embed.external';
	external: { uri: string; title: string; description: string; thumb?: BlobRef };
};

export type RecordEmbed = {
	$type: 'app.bsky.embed.record';
	record: { uri: string; cid: string };
};

export type Embed = ExternalEmbed | RecordEmbed;

export function externalEmbed(card: {
	uri: string;
	title: string;
	description: string;
	thumb?: BlobRef | null;
}): ExternalEmbed {
	const external: ExternalEmbed['external'] = {
		uri: card.uri,
		title: card.title,
		description: card.description
	};
	if (card.thumb) external.thumb = card.thumb;
	return { $type: 'app.bsky.embed.external', external };
}

export const recordEmbed = (ref: { uri: string; cid: string }): RecordEmbed => ({
	$type: 'app.bsky.embed.record',
	record: { uri: ref.uri, cid: ref.cid }
});
