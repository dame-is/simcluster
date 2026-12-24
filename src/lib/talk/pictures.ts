/**
 * The pictures that go with a line of chat (./Channel.svelte): how a line is
 * spoken of where only its start shows, how big a lone print is drawn in the
 * log (./LinePictures.svelte), and which of the files someone chose a line
 * still has room for (./PictureTray.svelte). Pure, so it can be tested.
 *
 * Several pictures are drawn as a pile, the way the Photos room draws an
 * album in its list (src/lib/photos/stack.ts).
 */

import { LINE_PICTURES } from '#lib/data/types.ts';
import { shapeOf } from '#lib/photos/rows.ts';

/**
 * A line, where only its start is shown: a pin, what a reply answers, a
 * notification. Its words, or how many pictures it is when it has none.
 */
export function lineGist(line: { text: string; pictures?: readonly unknown[] }): string {
	if (line.text.trim()) return line.text;
	const n = line.pictures?.length ?? 0;
	return n > 1 ? `${n} pictures` : n ? 'A picture' : '';
}

/** The narrowest and the widest a lone print is drawn, width over height. */
export const NARROWEST = 0.5;
export const WIDEST = 2.4;

/**
 * The shape a lone print is drawn at. A picture narrower or wider than the
 * log has room for is cropped to the nearest shape it does, and shown whole
 * in the viewer.
 */
export const printShape = (width: number, height: number) =>
	Math.min(WIDEST, Math.max(NARROWEST, shapeOf(width / height)));

/** The room a lone print has in the log, in pixels: across and down. */
export type Room = { across: number; down: number };

/** In the chat room. */
export const ROOMY: Room = { across: 300, down: 240 };
/** In the chat over a room, which is drawn small. */
export const SNUG: Room = { across: 220, down: 170 };

/** How wide a lone print of this shape is drawn, so that it fits its room both ways. */
export const printWidth = (shape: number, room: Room) =>
	Math.round(Math.min(room.across, room.down * shape));

/**
 * Of the files someone chose, the ones a line that already has `have`
 * pictures can still take, and what to say when some were left behind.
 */
export function roomFor<T>(files: readonly T[], have: number): { taken: T[]; left: string | null } {
	const room = Math.max(0, LINE_PICTURES - have);
	if (files.length <= room) return { taken: [...files], left: null };
	const taken = files.slice(0, room);
	const most = `A line takes up to ${LINE_PICTURES} pictures`;
	if (!room) return { taken, left: `${most}, and this one has them.` };
	return {
		taken,
		left: `${most}, so only the first ${room === 1 ? 'one was' : `${room} were`} taken.`
	};
}
