/**
 * What the composer reads from Bluesky's public services, without the
 * person's sign-in: who a handle belongs to, the posts, feeds, lists and
 * starter packs a post embeds or replies to (from the public AppView, where
 * the Directory reads profiles), and a card for any other link (from Cardyb,
 * the service the Bluesky app makes its link cards with). So Bluesky sees
 * the handles mentioned and the links put in a post, as it would if the
 * post were written in its own app.
 *
 * Every read here answers null rather than throwing: a card that cannot be
 * made, or a handle that belongs to nobody, is an ordinary outcome. Only a
 * handle that could not be asked about is told apart, since posting without
 * the mention would leave out someone who does exist.
 */

import { PUBLIC_APPVIEW } from '#lib/atproto/config.ts';
import { atUri, type RecordLink, type StrongRef } from './embed.ts';
import { fitThumb } from './images.ts';

const CARDYB = 'https://cardyb.bsky.app';
const TIMEOUT_MS = 8_000;

/** What an address answers: null when it turns the question down (400), undefined when it gives no answer. */
async function getJson(
	url: string,
	signal?: AbortSignal
): Promise<Record<string, unknown> | null | undefined> {
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	try {
		const res = await fetch(url, {
			credentials: 'omit',
			// Browsers from before 2024 lack AbortSignal.any: they wait the timeout out.
			signal: signal && 'any' in AbortSignal ? AbortSignal.any([signal, timeout]) : timeout
		});
		if (!res.ok) return res.status === 400 ? null : undefined;
		const body: unknown = await res.json();
		return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
	} catch {
		return undefined;
	}
}

const str = (value: unknown) => (typeof value === 'string' ? value : '');

const handles = new Map<string, Promise<string | null | undefined>>();

/** The DID a handle belongs to: null when it belongs to nobody, undefined when that could not be asked. */
export function resolveHandle(handle: string): Promise<string | null | undefined> {
	const key = handle.toLowerCase();
	let asked = handles.get(key);
	if (!asked) {
		const params = new URLSearchParams({ handle: key });
		asked = getJson(`${PUBLIC_APPVIEW}/xrpc/com.atproto.identity.resolveHandle?${params}`).then(
			(body) => {
				const did = str(body?.did);
				if (did.startsWith('did:')) return did;
				// Not remembered, so it is asked again next time.
				handles.delete(key);
				return body === undefined ? undefined : null;
			}
		);
		handles.set(key, asked);
	}
	return asked;
}

export type Author = { did: string; handle: string; displayName?: string; avatar?: string };

/**
 * Who may reply under a thread, from its threadgate: some of `mention`
 * (people the first post mentions), `following` (people its author
 * follows), `follower` (people who follow its author) and `list` (people
 * on lists its author chose). Empty: nobody may.
 */
export type Gate = { rules: ('mention' | 'following' | 'follower' | 'list')[] };

/** A post, as much of it as the composer shows: to quote, or to reply to. */
export type ShownPost = {
	kind: 'post';
	uri: string;
	cid: string;
	author: Author;
	text: string;
	at: string;
	/** Its pictures' small copies, from Bluesky's image server. */
	images: { thumb: string; alt: string }[];
	/** The first post of the thread it replies in, or null when it starts one. */
	root: StrongRef | null;
	/** Present when its thread limits who can reply. Only a thread's first post carries it. */
	gate: Gate | null;
	/** When Bluesky took it in, and when it took in an edit, if it was edited. */
	indexedAt: string;
	editedAt: string | null;
};

/** A feed, list or starter pack, as much as the composer shows. */
export type ShownRecord = {
	kind: 'feed' | 'list' | 'pack';
	uri: string;
	cid: string;
	name: string;
	description: string;
	avatar?: string;
	creator: Author;
};

export type Embeddable = ShownPost | ShownRecord;

const obj = (value: unknown) =>
	value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};

function author(value: unknown, fallback: Partial<Author> = {}): Author {
	const a = obj(value);
	return {
		did: str(a.did) || fallback.did || '',
		handle: str(a.handle) || fallback.handle || '',
		displayName: str(a.displayName).trim() || undefined,
		avatar: str(a.avatar) || undefined
	};
}

function strongRef(value: unknown): StrongRef | null {
	const r = obj(value);
	return str(r.uri) && str(r.cid) ? { uri: str(r.uri), cid: str(r.cid) } : null;
}

const RULES: Record<string, Gate['rules'][number]> = {
	'app.bsky.feed.threadgate#mentionRule': 'mention',
	'app.bsky.feed.threadgate#followingRule': 'following',
	'app.bsky.feed.threadgate#followerRule': 'follower',
	'app.bsky.feed.threadgate#listRule': 'list'
};

function gate(view: unknown): Gate | null {
	const record = obj(obj(view).record);
	// A threadgate with no allow list leaves replies open (it may only hide some).
	if (!Array.isArray(record.allow)) return null;
	const rules = record.allow.flatMap((rule) => {
		const kind = RULES[str(obj(rule).$type)];
		return kind ? [kind] : [];
	});
	return { rules: [...new Set(rules)] };
}

/** A post view from the AppView (app.bsky.feed.defs#postView), as the composer needs it. */
function shownPost(view: unknown): ShownPost | null {
	const post = obj(view);
	const uri = str(post.uri);
	const cid = str(post.cid);
	if (!uri || !cid) return null;
	const record = obj(post.record);
	const embed = obj(post.embed);
	const media =
		str(embed.$type) === 'app.bsky.embed.recordWithMedia#view' ? obj(embed.media) : embed;
	const images =
		str(media.$type) === 'app.bsky.embed.images#view' && Array.isArray(media.images)
			? media.images.map((image) => ({ thumb: str(obj(image).thumb), alt: str(obj(image).alt) }))
			: [];
	return {
		kind: 'post',
		uri,
		cid,
		author: author(post.author, { did: uri.split('/')[2] }),
		text: str(record.text),
		at: str(record.createdAt),
		images: images.filter((image) => image.thumb),
		root: strongRef(obj(record.reply).root),
		gate: post.threadgate ? gate(post.threadgate) : null,
		indexedAt: str(post.indexedAt),
		editedAt: str(post.editedAt) || null
	};
}

/** Posts by their AT URIs, from the public AppView, keyed by URI. Missing ones are left out. */
export async function fetchPosts(uris: readonly string[]) {
	const params = new URLSearchParams();
	for (const uri of uris.slice(0, 25)) params.append('uris', uri);
	const body = await getJson(`${PUBLIC_APPVIEW}/xrpc/app.bsky.feed.getPosts?${params}`);
	const out = new Map<string, ShownPost>();
	for (const view of Array.isArray(body?.posts) ? body.posts : []) {
		const post = shownPost(view);
		if (post) out.set(post.uri, post);
	}
	return out;
}

/** What a reply needs: the post replied to, the thread's first post, and who may reply there. */
export type ReplyContext = {
	parent: ShownPost;
	root: StrongRef;
	rootAuthor: string;
	gate: Gate | null;
};

/** The context for replying to the post at `uri`, or null when it cannot be found. */
export async function fetchReplyContext(uri: string) {
	const parent = (await fetchPosts([uri])).get(uri);
	if (!parent) return null;
	const root = parent.root ?? { uri: parent.uri, cid: parent.cid };
	// Who may reply is set on the thread's first post.
	const first = parent.root ? (await fetchPosts([root.uri])).get(root.uri) : parent;
	const context: ReplyContext = {
		parent,
		root,
		rootAuthor: root.uri.split('/')[2],
		gate: first?.gate ?? null
	};
	return context;
}

async function didOf(actor: string) {
	return actor.startsWith('did:') ? actor : await resolveHandle(actor);
}

/** The record a bsky.app link names, or null when it cannot be found. */
export async function fetchRecord(link: RecordLink): Promise<Embeddable | null> {
	const did = await didOf(link.actor);
	if (!did) return null;
	const uri = atUri(link, did);
	if (link.kind === 'post') return (await fetchPosts([uri])).get(uri) ?? null;

	const query =
		link.kind === 'feed'
			? `app.bsky.feed.getFeedGenerator?feed=${encodeURIComponent(uri)}`
			: link.kind === 'list'
				? `app.bsky.graph.getList?limit=1&list=${encodeURIComponent(uri)}`
				: `app.bsky.graph.getStarterPack?starterPack=${encodeURIComponent(uri)}`;
	const body = await getJson(`${PUBLIC_APPVIEW}/xrpc/${query}`);
	const view = obj(
		link.kind === 'feed' ? body?.view : link.kind === 'list' ? body?.list : body?.starterPack
	);
	if (!str(view.uri) || !str(view.cid)) return null;
	const record = obj(view.record);
	return {
		kind: link.kind,
		uri: str(view.uri),
		cid: str(view.cid),
		name: (str(view.displayName) || str(view.name) || str(record.name)).trim(),
		description: (str(view.description) || str(record.description)).trim(),
		avatar: str(view.avatar) || undefined,
		creator: author(view.creator, { did })
	};
}

/** What a link card shows. `image` is an address to fetch the picture from, if the page has one. */
export type Card = { uri: string; title: string; description: string; image: string | null };

/** A card for a link, from Cardyb, or null when none could be made. */
export async function fetchCard(uri: string, signal?: AbortSignal): Promise<Card | null> {
	const body = await getJson(`${CARDYB}/v1/extract?url=${encodeURIComponent(uri)}`, signal);
	if (!body || body.error) return null;
	const title = str(body.title).trim();
	const description = str(body.description).trim();
	const image = str(body.image) || null;
	if (!title && !description && !image) return null;
	return { uri, title, description, image };
}

/**
 * A card's picture as a file, small enough to upload: fetched through
 * Cardyb (which a browser may read from any page), then made smaller, as a
 * JPEG, if it is too big. Null when it cannot be fetched or made to fit; the
 * card then goes without a picture.
 */
export async function fetchThumb(image: string): Promise<Blob | null> {
	const url = image.startsWith(`${CARDYB}/`)
		? image
		: `${CARDYB}/v1/image?url=${encodeURIComponent(image)}`;
	try {
		const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (!res.ok) return null;
		const blob = await res.blob();
		if (!blob.type.startsWith('image/')) return null;
		return await fitThumb(blob);
	} catch {
		return null;
	}
}
