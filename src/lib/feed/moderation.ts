/**
 * What the Feed room shows of a post, from the labels on it and on its
 * author. The AppView sends a post with the labels its own moderation and
 * the author have put on it; this decides, from those, whether the post is
 * left out, shown behind a cover, or shown with its pictures covered. What
 * covers pictures follows what the person has chosen on Bluesky, by the
 * rules every room shares (src/lib/labels/labels.ts).
 *
 * Signed out, the room also leaves out anyone who asks apps not to show
 * them to people who are signed out (Bluesky's `!no-unauthenticated`), the
 * way the Directory does.
 *
 * Pure, so it can be tested without a browser.
 */

import { coverFor, isContentLabel, type Cover, type Viewer } from '#lib/labels/labels.ts';
import type { Author, Label } from './types.ts';

export type Decision = {
	/** Left out of the room altogether. */
	hide: boolean;
	/** Left out of lists by the person's own choice on Bluesky. A link to it still opens it, covered. */
	leaveOut: boolean;
	/** Shown behind a cover that says this, until someone chooses to see it. */
	cover: string | null;
	/** What covers its pictures and video, if anything does. */
	media: Cover | null;
};

const values = (labels: readonly Label[] | undefined) =>
	new Set((labels ?? []).filter((label) => !label.neg).map((label) => label.val));

/** Whether an account asks apps not to show it to people who are signed out. */
export const signedOutOnly = (author: Pick<Author, 'labels'>) =>
	values(author.labels).has('!no-unauthenticated');

export function decide(post: { author: Author; labels?: Label[] }, viewer: Viewer): Decision {
	const on = values(post.labels);
	const of = values(post.author.labels);
	const hide =
		on.has('!hide') ||
		of.has('!hide') ||
		(viewer.did === null && of.has('!no-unauthenticated')) ||
		!!post.author.viewer?.blocking ||
		!!post.author.viewer?.blockedBy;

	let cover: string | null = null;
	if (on.has('!warn') || of.has('!warn')) cover = 'Content warning';
	else if (post.author.viewer?.muted) cover = 'An account you muted';

	const media = coverFor([...on].filter(isContentLabel), viewer, post.author.did);
	return { hide, leaveOut: !!media?.leaveOut, cover, media };
}
