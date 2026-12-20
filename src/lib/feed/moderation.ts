/**
 * What the Feed room shows of a post, from the labels on it and on its
 * author. The AppView sends a post with the labels its own moderation and
 * the author have put on it; this decides, from those, whether the post is
 * left out, shown behind a cover, or shown with its pictures covered.
 *
 * Signed out, the room also leaves out anyone who asks apps not to show
 * them to people who are signed out (Bluesky's `!no-unauthenticated`), the
 * way the Directory does.
 *
 * Pure, so it can be tested without a browser.
 */

import type { Author, Label } from './types.ts';

/** Labels that cover a post's pictures and video, and what the cover says. */
const MEDIA: Record<string, string> = {
	porn: 'Adult content',
	sexual: 'Sexually suggestive',
	nudity: 'Nudity',
	'graphic-media': 'Graphic media',
	gore: 'Graphic media'
};

export type Decision = {
	/** Left out of the room altogether. */
	hide: boolean;
	/** Shown behind a cover that says this, until someone chooses to see it. */
	cover: string | null;
	/** Its pictures and video covered, with this said on the cover. */
	media: string | null;
	/** Whether the media cover can be lifted here. Not for adult content when signed out, as on Bluesky. */
	canShowMedia: boolean;
};

const values = (labels: readonly Label[] | undefined) =>
	new Set((labels ?? []).filter((label) => !label.neg).map((label) => label.val));

/** Whether an account asks apps not to show it to people who are signed out. */
export const signedOutOnly = (author: Pick<Author, 'labels'>) =>
	values(author.labels).has('!no-unauthenticated');

export function decide(post: { author: Author; labels?: Label[] }, signedIn: boolean): Decision {
	const on = values(post.labels);
	const of = values(post.author.labels);
	const hide =
		on.has('!hide') ||
		of.has('!hide') ||
		(!signedIn && of.has('!no-unauthenticated')) ||
		!!post.author.viewer?.blocking ||
		!!post.author.viewer?.blockedBy;

	let cover: string | null = null;
	if (on.has('!warn') || of.has('!warn')) cover = 'Content warning';
	else if (post.author.viewer?.muted) cover = 'An account you muted';

	let media: string | null = null;
	for (const [val, text] of Object.entries(MEDIA)) {
		if (on.has(val)) {
			media = text;
			break;
		}
	}
	const adult = on.has('porn') || on.has('sexual') || on.has('nudity');
	return { hide, cover, media, canShowMedia: !(adult && !signedIn) };
}
