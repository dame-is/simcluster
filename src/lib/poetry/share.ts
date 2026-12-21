/**
 * "Post to Bluesky": a poem of the member's own, opened in the post
 * composer (src/lib/bluesky/composer.svelte.ts) as a picture of it with a
 * few words to start from, which they can change before it goes. The post
 * that goes out is noted on the poem, so the wall can link to it, and the
 * note is taken off again if the post is deleted from the composer.
 *
 * The draft is kept under the poem's own key, so a poem half shared and a
 * post being written about something else are kept apart.
 */

import { composer, type Sent } from '#lib/bluesky/composer.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import type { Poem } from '#lib/data/types.ts';

const KEY = 'poem ';

/** The key a poem's post is drafted under, and the poem a key is for. */
export const shareKey = (id: string) => `${KEY}${id}`;
export const poemOfKey = (key: string) => (key.startsWith(KEY) ? key.slice(KEY.length) : null);

/** A Bluesky post's length limit, in what a reader sees as characters. */
const POST = 300;

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : null;
const lengthOf = (text: string) =>
	segmenter ? [...segmenter.segment(text)].length : [...text].length;

const repoOf = (uri: string) => /^at:\/\/([^/]+)\//.exec(uri)?.[1] ?? null;

/** Where the words came from, said for a post: the day's post, the poet's own, or someone's. */
export function creditOf(poem: Pick<Poem, 'day' | 'sources' | 'by'>): string {
	if (poem.day) return 'Cut from a Top Chicken post, in Post Poetry';
	const repos = new Set(poem.sources.map(repoOf).filter(Boolean));
	if (repos.size === 1 && repos.has(poem.by.id)) return 'Cut from my own posts, in Post Poetry';
	return repos.size ? 'Cut from a friend’s posts, in Post Poetry' : 'Made in Post Poetry';
}

/**
 * The words a poem's post starts with: its name, its words if they fit,
 * and where they came from. Within a post's length, whatever the poem.
 */
export function shareText(poem: Pick<Poem, 'name' | 'text' | 'day' | 'sources' | 'by'>): string {
	const credit = creditOf(poem);
	const name = poem.name ? `“${poem.name}”` : '';
	const parts = [name, poem.text, credit].filter(Boolean);
	const whole = parts.join('\n\n');
	if (lengthOf(whole) <= POST) return whole;
	const short = [name, credit].filter(Boolean).join('\n\n');
	return lengthOf(short) <= POST ? short : credit;
}

/** Open the composer on a poem's post, with its picture when there is one. */
export function sharePoem(poem: Poem, picture: Parameters<typeof composer.share>[2]) {
	composer.share(shareKey(poem.id), shareText(poem), picture);
}

/** What to note on which poems after the composer says what it did: nothing, when that was about none. */
export function heard(
	sent: Sent,
	poems: readonly Pick<Poem, 'id' | 'bluesky'>[]
): { id: string; bluesky: string }[] {
	if (sent.kind === 'posted') {
		if (sent.intent.kind !== 'share' || !sent.posts.length) return [];
		const id = poemOfKey(sent.intent.key);
		return id ? [{ id, bluesky: sent.posts[0].uri }] : [];
	}
	if (sent.kind === 'deleted') {
		const gone = new Set(sent.uris);
		return poems
			.filter((p) => p.bluesky && gone.has(p.bluesky))
			.map((p) => ({ id: p.id, bluesky: '' }));
	}
	return [];
}

let listening = false;

/** Hear the composer from now on, for as long as the page is open. Once is enough. */
export function hearShares() {
	if (listening) return;
	listening = true;
	composer.listen((sent) => {
		for (const { id, bluesky } of heard(sent, store.db.poems))
			void store.sharedPoem(id, { bluesky });
	});
}
