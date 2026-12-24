/**
 * The whole list of emoji (./emojiList.ts), fetched the first time a picker
 * opens (./EmojiPicker.svelte) and kept for the visit, without the ones this
 * browser can't show (`offered` in ./emoji.ts).
 *
 * Whether an emoji can be shown is found by drawing it, small and out of
 * sight: a font without it draws a box in the ink it is given. One joined out
 * of others is only measured, since a font without it sets those others side
 * by side.
 */

import { JOINER, offered, readGroups, type Group } from './emoji.ts';

let pending: Promise<Group[]> | undefined;

export function loadEmoji(): Promise<Group[]> {
	if (!pending) {
		pending = import('./emojiList.ts').then(({ LIST }) => offered(readGroups(LIST), drawing()));
		// A failed read is tried again the next time a picker opens, not kept.
		pending.catch(() => (pending = undefined));
	}
	return pending;
}

/** One every font of emoji has, to measure the rest by. */
const PLAIN = '😀';
const SIZE = 16;

/**
 * Says whether an emoji comes out as one picture. In a browser that can't
 * tell (no canvas, or one that hides what is on it, or a font of emoji with
 * no colours) it says yes to all of them.
 */
function drawing(): (emoji: string) => boolean {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = SIZE;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) return () => true;
	context.textBaseline = 'top';
	context.font = `${SIZE - 4}px ${getComputedStyle(document.body).fontFamily}`;

	const inked = (emoji: string, ink: string): string => {
		context.clearRect(0, 0, SIZE, SIZE);
		context.fillStyle = ink;
		context.fillText(emoji, 0, 0);
		return context.getImageData(0, 0, SIZE, SIZE).data.join();
	};
	/** A picture has colours of its own, so it is the same in black ink and in white. */
	const coloured = (emoji: string) => inked(emoji, '#000') === inked(emoji, '#fff');
	if (!coloured(PLAIN)) return () => true;

	const width = context.measureText(PLAIN).width;
	return (emoji) =>
		emoji.includes(JOINER) ? context.measureText(emoji).width < width * 1.5 : coloured(emoji);
}
