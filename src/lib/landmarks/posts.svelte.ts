import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { PUBLIC_APPVIEW } from '#lib/atproto/config.ts';
import { webLink } from '#lib/feed/richtext.ts';

/**
 * Bluesky posts, read live from Bluesky's public AppView as a signed-out
 * visitor to bsky.app would get them. The Landmarks files only say which
 * posts; what is in them is the author's, and is asked for when it is
 * looked at, so a deleted post is gone here too.
 */

const BATCH = 25;
const LANES = 2;
const TIMEOUT_MS = 10_000;

export type Image = {
	thumb: string;
	fullsize: string;
	alt: string;
	aspectRatio?: { width: number; height: number };
};
export type External = { uri: string; title: string; description: string; thumb?: string };

type Media =
	| { $type: 'app.bsky.embed.images#view'; images: Image[] }
	| { $type: 'app.bsky.embed.external#view'; external: External }
	| {
			$type: 'app.bsky.embed.video#view';
			thumbnail?: string;
			alt?: string;
			aspectRatio?: { width: number; height: number };
	  };

type Quoted = {
	$type?: string;
	uri?: string;
	author?: Author;
	value?: { text?: string };
	embeds?: (Media | { $type: string })[];
	labels?: { val: string }[];
};

export type Author = {
	did: string;
	handle: string;
	displayName?: string;
	avatar?: string;
	labels?: { val: string }[];
};

export type PostView = {
	uri: string;
	author: Author;
	record: { text?: string; createdAt?: string };
	embed?:
		| Media
		| { $type: 'app.bsky.embed.record#view'; record: Quoted }
		| { $type: 'app.bsky.embed.recordWithMedia#view'; media: Media; record: { record: Quoted } };
	likeCount?: number;
	repostCount?: number;
	replyCount?: number;
	quoteCount?: number;
	indexedAt?: string;
	labels?: { val: string }[];
};

/** Each post asked about, by URI. `null`: Bluesky has no such post (deleted, or its author is gone). */
export const posts = new SvelteMap<string, PostView | null>();
const failed = new SvelteSet<string>();
const asked = new Set<string>();
const queue: string[] = [];
let flying = 0;

const isPost = (uri: string) => /^at:\/\/[^/]+\/app\.bsky\.feed\.post\/[^/]+$/.test(uri);

/** Ask for the posts not asked for yet. They arrive in `posts`. */
export function wantPosts(uris: readonly (string | null | undefined)[]) {
	for (const uri of uris) {
		if (!uri || !isPost(uri) || asked.has(uri)) continue;
		asked.add(uri);
		failed.delete(uri);
		queue.push(uri);
	}
	pump();
}

/** Whether the read of a post failed (as opposed to finding it gone). */
export const postFailed = (uri: string) => failed.has(uri);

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
		const params = new URLSearchParams(batch.map((uri) => ['uris', uri]));
		const res = await fetch(`${PUBLIC_APPVIEW}/xrpc/app.bsky.feed.getPosts?${params}`, {
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (!res.ok) throw new Error(String(res.status));
		const data = (await res.json()) as { posts?: PostView[] };
		const got = new Map((data.posts ?? []).map((post) => [post.uri, post]));
		for (const uri of batch) posts.set(uri, got.get(uri) ?? null);
	} catch {
		for (const uri of batch) {
			asked.delete(uri);
			failed.add(uri);
		}
	}
}

/** Whether a post's author asks apps not to show them to signed-out visitors (Bluesky's `!no-unauthenticated`). */
export const asksPrivacy = (author: { labels?: { val: string }[] } | undefined) =>
	!!author?.labels?.some((label) => label.val === '!no-unauthenticated');

/** Labels that bsky.app hides behind a warning for a signed-out visitor. */
const ADULT = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);

/** The label a post's pictures are hidden for, if any. */
export const warning = (post: { labels?: { val: string }[] }) =>
	post.labels?.find((label) => ADULT.has(label.val))?.val;

/** What a post shows besides its words: pictures, a video's still, a link card. */
export type Shown =
	| { kind: 'images'; images: Image[] }
	| { kind: 'video'; thumb?: string; alt: string; ratio?: number }
	| { kind: 'link'; external: External };

function shownOf(media: Media | { $type: string } | undefined): Shown | null {
	if (!media) return null;
	if (media.$type === 'app.bsky.embed.images#view')
		return { kind: 'images', images: (media as Extract<Media, { images: Image[] }>).images };
	if (media.$type === 'app.bsky.embed.external#view') {
		const { external } = media as Extract<Media, { external: External }>;
		const uri = webLink(external.uri);
		return uri ? { kind: 'link', external: { ...external, uri } } : null;
	}
	if (media.$type === 'app.bsky.embed.video#view') {
		const video = media as Extract<Media, { $type: 'app.bsky.embed.video#view' }>;
		const ratio = video.aspectRatio
			? video.aspectRatio.width / video.aspectRatio.height
			: undefined;
		return { kind: 'video', thumb: video.thumbnail, alt: video.alt ?? '', ratio };
	}
	return null;
}

/** A post's pictures, video still or link card. */
export function mediaOf(post: PostView): Shown | null {
	const embed = post.embed;
	if (!embed) return null;
	if (embed.$type === 'app.bsky.embed.recordWithMedia#view') return shownOf(embed.media);
	if (embed.$type === 'app.bsky.embed.record#view') return null;
	return shownOf(embed);
}

/**
 * The post a post quotes, as far as it is shown inside it: its author, words
 * and first picture. The picture is left out where the quoted post would not
 * show it on its own: labelled for adults, or from someone who asks not to
 * be shown to signed-out visitors.
 */
export function quoteOf(
	post: PostView
): { uri: string; author?: Author; text: string; media: Shown | null } | null {
	const embed = post.embed;
	const quoted =
		embed?.$type === 'app.bsky.embed.record#view'
			? embed.record
			: embed?.$type === 'app.bsky.embed.recordWithMedia#view'
				? embed.record.record
				: null;
	if (!quoted?.uri || quoted.$type !== 'app.bsky.embed.record#viewRecord') return null;
	return {
		uri: quoted.uri,
		author: quoted.author,
		text: quoted.value?.text ?? '',
		media: warning(quoted) || asksPrivacy(quoted.author) ? null : shownOf(quoted.embeds?.[0])
	};
}

/** The first picture a post shows, for a thumbnail. */
export function coverOf(post: PostView): { src: string; alt: string } | null {
	const media = mediaOf(post) ?? quoteOf(post)?.media ?? null;
	if (!media) return null;
	if (media.kind === 'images' && media.images[0])
		return { src: media.images[0].thumb, alt: media.images[0].alt };
	if (media.kind === 'video' && media.thumb) return { src: media.thumb, alt: media.alt };
	if (media.kind === 'link' && media.external.thumb)
		return { src: media.external.thumb, alt: media.external.title };
	return null;
}
