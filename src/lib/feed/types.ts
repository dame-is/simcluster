/**
 * The parts of Bluesky's post views the Feed room reads, as the AppView
 * returns them (app.bsky.feed.defs, app.bsky.embed.*). Written out by hand,
 * and only as far as the room uses them: anything else in a view is left
 * alone, and anything missing is treated as absent.
 */

export type Label = { src: string; uri?: string; val: string; neg?: boolean; cts?: string };

export type Author = {
	did: string;
	handle: string;
	displayName?: string;
	avatar?: string;
	labels?: Label[];
	/** How the signed-in viewer stands with this account, when the AppView was asked as them. */
	viewer?: { muted?: boolean; blockedBy?: boolean; blocking?: string };
};

export type StrongRef = { uri: string; cid: string };

export type FacetFeature =
	| { $type: 'app.bsky.richtext.facet#link'; uri: string }
	| { $type: 'app.bsky.richtext.facet#mention'; did: string }
	| { $type: 'app.bsky.richtext.facet#tag'; tag: string };

export type Facet = { index: { byteStart: number; byteEnd: number }; features: FacetFeature[] };

export type PostRecord = {
	$type?: string;
	text: string;
	facets?: Facet[];
	createdAt: string;
	reply?: { root: StrongRef; parent: StrongRef };
	langs?: string[];
	embed?: unknown;
};

export type AspectRatio = { width: number; height: number };

export type ImageView = { thumb: string; fullsize: string; alt: string; aspectRatio?: AspectRatio };

export type ExternalView = { uri: string; title: string; description: string; thumb?: string };

export type MediaView =
	| { $type: 'app.bsky.embed.images#view'; images: ImageView[] }
	| { $type: 'app.bsky.embed.external#view'; external: ExternalView }
	| {
			$type: 'app.bsky.embed.video#view';
			cid: string;
			playlist: string;
			thumbnail?: string;
			alt?: string;
			aspectRatio?: AspectRatio;
	  };

/** A record shown inside a post: a quoted post, a feed, a list, or one that can't be shown. */
export type EmbeddedRecord =
	| {
			$type: 'app.bsky.embed.record#viewRecord';
			uri: string;
			cid: string;
			author: Author;
			value: PostRecord;
			labels?: Label[];
			indexedAt: string;
			embeds?: EmbedView[];
	  }
	| { $type: 'app.bsky.embed.record#viewNotFound'; uri: string }
	| { $type: 'app.bsky.embed.record#viewBlocked'; uri: string }
	| { $type: 'app.bsky.embed.record#viewDetached'; uri: string }
	| {
			$type: 'app.bsky.feed.defs#generatorView';
			uri: string;
			displayName: string;
			description?: string;
			avatar?: string;
			creator: Author;
	  }
	| {
			$type: 'app.bsky.graph.defs#listView';
			uri: string;
			name: string;
			description?: string;
			avatar?: string;
			creator: Author;
	  }
	| {
			$type: 'app.bsky.graph.defs#starterPackViewBasic';
			uri: string;
			record: { name?: string; description?: string };
			creator: Author;
	  };

export type EmbedView =
	| MediaView
	| { $type: 'app.bsky.embed.record#view'; record: EmbeddedRecord }
	| {
			$type: 'app.bsky.embed.recordWithMedia#view';
			record: { record: EmbeddedRecord };
			media: MediaView;
	  };

export type Viewer = {
	/** The URI of the viewer's like of this post, if they have liked it. */
	like?: string;
	/** The URI of the viewer's repost of it. */
	repost?: string;
	replyDisabled?: boolean;
	embeddingDisabled?: boolean;
};

export type PostView = {
	uri: string;
	cid: string;
	author: Author;
	record: PostRecord;
	embed?: EmbedView;
	replyCount?: number;
	repostCount?: number;
	likeCount?: number;
	quoteCount?: number;
	indexedAt: string;
	/** When its author last edited it, if they have (Bluesky allows one edit, soon after posting). */
	editedAt?: string;
	viewer?: Viewer;
	labels?: Label[];
};

export type ThreadPost = {
	$type: 'app.bsky.feed.defs#threadViewPost';
	post: PostView;
	parent?: ThreadNode;
	replies?: ThreadNode[];
};

export type ThreadNode =
	| ThreadPost
	| { $type: 'app.bsky.feed.defs#notFoundPost'; uri: string; notFound: true }
	| { $type: 'app.bsky.feed.defs#blockedPost'; uri: string; blocked: true };

const AT_URI =
	/^at:\/\/(did:[a-z]{1,32}:[\w.:%-]{0,2000}[\w.-])\/([a-zA-Z0-9.-]+)\/(?!\.{1,2}$)([\w.:~-]{1,512})$/;

/**
 * The parts of an at:// URI: whose repo, which collection, which record.
 * Null unless it is one the AppView takes: an account by its DID, and a key
 * the protocol allows.
 */
export function parseAtUri(uri: string): { did: string; collection: string; rkey: string } | null {
	const match = AT_URI.exec(uri);
	return match ? { did: match[1], collection: match[2], rkey: match[3] } : null;
}

/** The DID of the account a record's URI belongs to, or '' when it isn't one. */
export const didOf = (uri: string) => parseAtUri(uri)?.did ?? '';
