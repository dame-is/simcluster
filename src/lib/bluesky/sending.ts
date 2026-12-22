/**
 * What the composer (Composer.svelte) decides as it sends: under which
 * record keys a draft goes out, whether an earlier try of it went through
 * after all, and what a failure leaves open.
 *
 * A draft gets its keys at its first try and keeps them, changed or not and
 * across reloads (drafts.ts), until it is known what became of them. A repo
 * holds one post under a key, so whichever try lands, the draft goes out
 * once.
 */

import type { Fetcher } from '#lib/atproto/xrpc.ts';
import { warningsOf } from '#lib/labels/labels.ts';
import type { ImageItem } from './embed.ts';
import {
	ChangedElsewhere,
	findPosts,
	NeedsPermission,
	newKey,
	publishThread,
	Unsettled,
	type PostDraft,
	type Posted,
	type PostRecord,
	type ThreadDraft
} from './post.ts';
import { prepare } from './richtext.ts';

export type Phase =
	| { kind: 'loading' }
	| { kind: 'blocked'; error: string }
	| { kind: 'writing' }
	| { kind: 'sending' }
	| {
			kind: 'failed';
			error: string;
			/** The post has to be opened again before another try can do any good. */
			reopen?: boolean;
	  }
	| {
			kind: 'done';
			posted: Posted[];
			createdAt: string;
			edited: boolean;
			reply: boolean;
			/** Said of a post that turned out to be up already, in place of the usual words. */
			note?: string;
	  }
	| { kind: 'deleted'; count: number };

/** Whether the composer is through with what it has open, so asking for that again opens it afresh. */
export const isOver = (phase: Phase) =>
	phase.kind === 'done' ||
	phase.kind === 'deleted' ||
	phase.kind === 'blocked' ||
	(phase.kind === 'failed' && !!phase.reopen);

/** Where a failure leaves the composer, with `fallback` for one that has no words of its own. */
export function afterFailure(e: unknown, fallback: string): Phase {
	if (e instanceof NeedsPermission) return { kind: 'writing' };
	return {
		kind: 'failed',
		error: e instanceof Error ? e.message : fallback,
		reopen: e instanceof ChangedElsewhere
	};
}

/** What an earlier try of a draft put on the account: nothing when it had none. Unsettled when it can't be told. */
export async function landed(
	session: Fetcher,
	repo: string,
	held: readonly string[]
): Promise<Posted[]> {
	try {
		return await findPosts(session, repo, held);
	} catch (e) {
		console.warn('Earlier try', e);
		throw new Unsettled(
			'Your server can’t say just now whether an earlier try went through, so your words are kept here. Try again in a moment.'
		);
	}
}

function parts(record: PostRecord): {
	images: ImageItem[];
	quoted: string | null;
	card: string | null;
	links: string[];
} {
	const embed = record.embed;
	const both = embed?.$type === 'app.bsky.embed.recordWithMedia';
	const media = both ? embed.media : embed;
	const quote = both ? embed.record : embed;
	return {
		images: media?.$type === 'app.bsky.embed.images' ? media.images : [],
		quoted: quote?.$type === 'app.bsky.embed.record' ? quote.record.uri : null,
		card: media?.$type === 'app.bsky.embed.external' ? media.external.uri : null,
		links: (record.facets ?? [])
			.flatMap((facet) => facet.features)
			.flatMap((one) => (one.$type === 'app.bsky.richtext.facet#link' ? [one.uri] : []))
	};
}

/**
 * Whether a post that is up says what its draft says now, where its links go
 * included, since a long one is shortened in the text. A card or embed may
 * load on one try and not on the next, so one that only one of the two has
 * for that reason doesn't count.
 */
function says(record: PostRecord, draft: PostDraft): boolean {
	const { images, quoted, card, links } = parts(record);
	const { text, spans } = prepare(draft.raw);
	const now = spans.flatMap((span) => (span.kind === 'link' ? [span.uri] : []));
	return (
		record.text === text &&
		links.join('\n') === now.join('\n') &&
		[...warningsOf(record.labels)].sort().join() === [...draft.labels].sort().join() &&
		(draft.unloaded || !quoted || quoted === draft.record?.uri) &&
		(draft.unloaded || !card || card === draft.card?.uri) &&
		images.length === draft.images.length &&
		images.every(({ alt, image, aspectRatio }, i) => {
			const now = draft.images[i];
			return (
				alt === now.alt &&
				image.size === now.blob.size &&
				aspectRatio?.width === now.width &&
				aspectRatio.height === now.height
			);
		})
	);
}

/**
 * Send a draft, unless an earlier try turns out to have gone through. `held`
 * is the keys it has from that try, if any, and `hold` keeps the ones it has
 * now: it is called before anything is written, so that closing the page
 * partway doesn't lose them. Gives back what is on the account, and whether
 * that is what the draft says now rather than what it said then.
 */
export async function sendOnce(
	session: Fetcher,
	repo: string,
	thread: Omit<ThreadDraft, 'rkeys' | 'createdAt'>,
	held: readonly string[],
	hold: (rkeys: readonly string[]) => Promise<void>
): Promise<{ posted: Posted[]; asWritten: boolean }> {
	let posted = await landed(session, repo, held);
	if (!posted.length) {
		const rkeys = [...held];
		while (rkeys.length < thread.posts.length) rkeys.push(newKey());
		await hold(rkeys);
		try {
			// The time is this try's: a draft can wait for days between one and the next.
			const createdAt = new Date().toISOString();
			posted = await publishThread(session, repo, { ...thread, rkeys, createdAt });
		} catch (e) {
			if (!(e instanceof Unsettled)) await hold(held);
			throw e;
		}
		if (!held.length) return { posted, asWritten: true };
	}
	const asWritten =
		posted.length === thread.posts.length &&
		posted.every((post, i) => says(post.record, thread.posts[i]));
	return { posted, asWritten };
}
