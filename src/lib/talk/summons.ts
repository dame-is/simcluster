/**
 * Calling someone to a channel: `@@handle` in a line of chat, in whichever
 * room's channel it is said (./channels.ts). A member named that way who is
 * not reading that channel gets a card wherever they are, saying who is
 * calling them and offering the way there (./Summons.svelte). Nothing is
 * stored for it but the line itself: every member's browser reads the
 * channels anyway, and works out from them whether it is being called.
 *
 * A call lasts SUMMON_WINDOW. Someone who opens the site later than that
 * finds the line in the chat, and in their notifications, but gets no card.
 *
 * Pure, so it can be tested without a browser.
 */

import type { Message } from '#lib/data/types.ts';

/** How long a call stands: after this, the card no longer comes up for it. */
export const SUMMON_WINDOW = 10 * 60_000;

/**
 * `@@` and a handle, where a mention could start (the beginning, after a
 * space or an opening bracket), as Bluesky's pattern finds a mention: the
 * handle runs to the end of its last word, so a full stop after it is not
 * part of it.
 */
const CALL = /(^|[\s(])@@([a-zA-Z0-9.-]+)\b/g;

/** The handles a line calls to the chat, in lower case, each once. */
export function called(text: string): string[] {
	const out = new Set<string>();
	for (const match of text.matchAll(CALL)) {
		const handle = match[2].replace(/[.-]+$/, '').toLowerCase();
		if (handle.includes('.')) out.add(handle);
	}
	return [...out];
}

/** Whether a line calls `handle` to the chat. */
export const calls = (text: string, handle: string | null | undefined): boolean =>
	!!handle && called(text).includes(handle.toLowerCase());

/**
 * The calls to the chat waiting for member `me` (their DID and handle):
 * lines from someone else, from the last SUMMON_WINDOW, that call them and
 * that they have not answered yet (`answered`, by the line's id), oldest
 * first. A line from someone hidden from them (src/lib/blocks) calls nobody.
 */
export function waitingCalls(
	messages: readonly Message[],
	me: { id: string; handle: string | null | undefined },
	now: number,
	answered: ReadonlySet<string> = new Set()
): Message[] {
	if (!me.handle) return [];
	return messages.filter(
		(line) =>
			line.by.id !== me.id &&
			!line.veil &&
			now - line.at <= SUMMON_WINDOW &&
			!answered.has(line.id) &&
			calls(line.text, me.handle)
	);
}
