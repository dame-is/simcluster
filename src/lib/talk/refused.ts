/**
 * Lines of chat a member's server refused, and how they go back into the box
 * they were said in (./Channel.svelte). The rooms hold them until then
 * (src/lib/atproto/rooms.svelte.ts), since the channel may not be on the
 * screen when the refusal comes. Pure, so it can be tested.
 */

import type { ChannelId } from './channels.ts';

/** A refused line: its words (none, for one that was pictures alone), its channel, and the line it replied to. */
export type RefusedLine = {
	/** `repo/rkey`, so the ids of one member's lines sort in the order they were said. */
	id: string;
	text: string;
	channel: ChannelId;
	parent: string | null;
};

/**
 * What the box holds with these lines back in it: in the order they were
 * said, ahead of anything typed since. `before` is the lines put back
 * earlier, which are kept in that order with these unless they have been
 * changed or sent since. Gives back the lines to pass as `before` next time.
 * A line that was pictures alone has no words to put back, and is left out.
 */
export function putBack(
	draft: string,
	lines: readonly RefusedLine[],
	before: readonly RefusedLine[] = []
): { draft: string; lines: RefusedLine[] } {
	const head = before.map((line) => line.text).join('\n');
	const still = before.length > 0 && `${draft}\n`.startsWith(`${head}\n`);
	const typed = still ? draft.slice(head.length + 1) : draft;
	const worded = lines.filter((line) => line.text.trim());
	const back = [...(still ? before : []), ...worded].sort((a, b) => (a.id < b.id ? -1 : 1));
	const words = back.map((line) => line.text);
	return { draft: [...words, ...(typed.trim() ? [typed] : [])].join('\n'), lines: back };
}
