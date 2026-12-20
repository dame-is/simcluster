/**
 * What a post carries under its text, and how the parts combine.
 *
 * A post holds one embed. It can be pictures, a link card, or a record
 * (a quoted post, a feed, a list or a starter pack), or a record with
 * pictures or a card beside it (`app.bsky.embed.recordWithMedia`).
 *
 * The record and the card can come from the links in the text: the first
 * link the writer has not taken away decides. A bsky.app link to a post,
 * feed, list or starter pack embeds that record; any other link gets a
 * card. A post quoted on purpose (from a feed, say) takes the record's
 * place, and links to records in the text are then left as links.
 * Pictures take the card's place, as they do in the Bluesky app.
 *
 * Pure: no requests.
 */

import type { Span } from './richtext.ts';

export type RecordKind = 'post' | 'feed' | 'list' | 'pack';

/** The collection each kind of record lives in. */
export const COLLECTIONS: Record<RecordKind, string> = {
	post: 'app.bsky.feed.post',
	feed: 'app.bsky.feed.generator',
	list: 'app.bsky.graph.list',
	pack: 'app.bsky.graph.starterpack'
};

/** A record on Bluesky, as its bsky.app address names it: the account (handle or DID) and the key. */
export type RecordLink = { kind: RecordKind; actor: string; rkey: string };

const ACTOR = /^(did:[a-z]+:[a-zA-Z0-9._:%-]+|[a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+)$/;
const RKEY = /^[a-zA-Z0-9._:~-]{1,512}$/;
const UNDER_PROFILE: Record<string, RecordKind> = { post: 'post', feed: 'feed', lists: 'list' };

/** The record a bsky.app address points to, or null when it is not one. */
export function recordLink(uri: string): RecordLink | null {
	let url: URL;
	try {
		url = new URL(uri);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' || !['bsky.app', 'www.bsky.app'].includes(url.hostname)) {
		return null;
	}
	const parts = url.pathname.split('/').filter(Boolean);
	let kind: RecordKind | undefined;
	let actor: string | undefined;
	let rkey: string | undefined;
	if (parts[0] === 'profile' && parts.length === 4) {
		kind = UNDER_PROFILE[parts[2]];
		[, actor, , rkey] = parts;
	} else if (parts[0] === 'starter-pack' && parts.length === 3) {
		kind = 'pack';
		[, actor, rkey] = parts;
	}
	const who = decodeURIComponent(actor ?? '');
	if (!kind || !ACTOR.test(who) || !RKEY.test(rkey ?? '')) return null;
	return { kind, actor: who, rkey: rkey! };
}

/** The AT URI for a record link, once its account is known by DID. */
export const atUri = (link: RecordLink, did: string) =>
	`at://${did}/${COLLECTIONS[link.kind]}/${link.rkey}`;

export type Target =
	{ kind: 'record'; uri: string; link: RecordLink } | { kind: 'card'; uri: string };

/**
 * What the links in a post's text should embed, or null for nothing. With
 * `quoting`, the post already embeds a record, so record links are skipped.
 */
export function target(
	spans: readonly Span[],
	dismissed: ReadonlySet<string>,
	quoting = false
): Target | null {
	for (const span of spans) {
		if (span.kind !== 'link' || dismissed.has(span.uri)) continue;
		const link = recordLink(span.uri);
		if (link && quoting) continue;
		return link ? { kind: 'record', uri: span.uri, link } : { kind: 'card', uri: span.uri };
	}
	return null;
}

/** An uploaded file, as a record holds it. */
export type BlobRef = {
	$type: 'blob';
	ref: { $link: string };
	mimeType: string;
	size: number;
};

export type StrongRef = { uri: string; cid: string };

export type ExternalEmbed = {
	$type: 'app.bsky.embed.external';
	external: { uri: string; title: string; description: string; thumb?: BlobRef };
};

export type RecordEmbed = { $type: 'app.bsky.embed.record'; record: StrongRef };

export type ImageItem = {
	image: BlobRef;
	alt: string;
	aspectRatio?: { width: number; height: number };
};

export type ImagesEmbed = { $type: 'app.bsky.embed.images'; images: ImageItem[] };

export type RecordWithMediaEmbed = {
	$type: 'app.bsky.embed.recordWithMedia';
	record: RecordEmbed;
	media: ImagesEmbed | ExternalEmbed;
};

export type Embed = ExternalEmbed | RecordEmbed | ImagesEmbed | RecordWithMediaEmbed;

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

export const recordEmbed = (ref: StrongRef): RecordEmbed => ({
	$type: 'app.bsky.embed.record',
	record: { uri: ref.uri, cid: ref.cid }
});

export const imagesEmbed = (images: ImageItem[]): ImagesEmbed => ({
	$type: 'app.bsky.embed.images',
	images
});

/**
 * The one embed a post gets from its parts: pictures win over a card, and a
 * record goes with either as a record with media. Null when there is none.
 */
export function combine(parts: {
	images?: ImageItem[];
	card?: ExternalEmbed | null;
	record?: StrongRef | null;
}): Embed | null {
	const media = parts.images?.length ? imagesEmbed(parts.images) : (parts.card ?? null);
	if (!parts.record) return media;
	const record = recordEmbed(parts.record);
	return media ? { $type: 'app.bsky.embed.recordWithMedia', record, media } : record;
}

/** Content warnings a writer can put on their own post, as Bluesky names them. */
export const SELF_LABELS = [
	{ val: 'sexual', name: 'Suggestive' },
	{ val: 'nudity', name: 'Nudity' },
	{ val: 'porn', name: 'Adult content' },
	{ val: 'graphic-media', name: 'Graphic media' }
] as const;

export type SelfLabel = (typeof SELF_LABELS)[number]['val'];

export type SelfLabels = {
	$type: 'com.atproto.label.defs#selfLabels';
	values: { val: string }[];
};

export const selfLabels = (vals: readonly string[]): SelfLabels => ({
	$type: 'com.atproto.label.defs#selfLabels',
	values: vals.map((val) => ({ val }))
});
