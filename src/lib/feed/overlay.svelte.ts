import type { ImageView } from './types.ts';

/**
 * The two things the Feed room opens over itself: a picture at full size,
 * and the sign-in box when someone signed out presses like, repost or
 * reply. Each post asks for them here, and the room draws them once.
 */
class Overlay {
	/** The pictures of the post being looked at, and which one. */
	pictures = $state.raw<{ images: ImageView[]; index: number } | null>(null);
	/** What they tried that signing in would let them do ("like posts"), when the sign-in box is up. */
	signIn = $state<string | null>(null);

	show(images: ImageView[], index: number) {
		this.pictures = { images, index };
	}

	askToSignIn(why: string) {
		this.signIn = why;
	}
}

export const overlay = new Overlay();
