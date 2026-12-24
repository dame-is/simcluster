/**
 * Reactions: an emoji a member puts on a line in the chat, a thread or a
 * reply in the forum, an icebreaker answer or a reply to one. Each is a
 * `vote` record in the rooms space with an `emoji` beside its `subject` (one
 * without an emoji was an upvote in the Lab, a room that has closed).
 *
 * What is here decides what counts as an emoji, and gathers the reactions
 * on each thing by emoji. Pure, so it can be tested without a browser.
 */

import type { Veil } from '#lib/data/types.ts';

/**
 * What a reaction can be on: the collection the thing is kept in. A reply
 * is a reply in the forum, a comment on a poll or a reply to an answer.
 */
export type ReactionOn = 'message' | 'thread' | 'reply' | 'answer';

/** One member's reaction, as the rooms read it (src/lib/atproto/records.ts). */
export type Reaction = {
	/** The vote record's id, `repo/rkey`. */
	id: string;
	on: ReactionOn;
	/** The id of what it is on, `repo/rkey`. */
	subject: string;
	/** As written, made fully qualified (toEmoji). */
	emoji: string;
	/** Who reacted: their DID. */
	by: string;
	at: number;
	/** Set when whoever reacted is hidden from the member (src/lib/blocks): still counted, never named. */
	veil?: Veil;
};

/** The reactions on one thing with one emoji: who, in the order they reacted. */
export type Tally = { emoji: string; by: string[] };

/** The key reactions on a thing are kept under. Ids are unique within a collection, so the collection comes too. */
export const reactionKey = (on: ReactionOn, id: string) => `${on}:${id}`;

const VS16 = '\uFE0F';

/**
 * One emoji, as Unicode recommends it be shown everywhere (an "RGI" emoji:
 * a picture, a flag, a keycap, a skin tone, a family). Browsers from before
 * 2023 lack the pattern for that, and get a looser one.
 *
 * The pattern names every emoji there is, and a browser takes a while to make
 * it: in Chromium on 24 December 2026, with the processor slowed four times,
 * about 85ms of the 0.4 seconds of script a page ran before it showed. So it
 * is made the first time something asks whether it has an emoji, and not as
 * the site's code arrives, when every page waited for it.
 */
let rgi: RegExp | undefined;
function oneEmoji(): RegExp {
	if (rgi) return rgi;
	try {
		rgi = new RegExp('^\\p{RGI_Emoji}$', 'v');
	} catch {
		rgi =
			/^(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)$/u;
	}
	return rgi;
}

/**
 * `raw` as one emoji, fully qualified, or null when it is not one: what is
 * kept and shown. A heart typed without its emoji selector (U+2764 alone,
 * as some keyboards send it) is the same heart as one with it.
 */
export function toEmoji(raw: string | null | undefined): string | null {
	const text = raw?.trim();
	if (!text || text.length > 32) return null;
	if (oneEmoji().test(text)) return text;
	// A text-style symbol that becomes an emoji with the selector.
	if (!text.includes(VS16) && oneEmoji().test(text + VS16)) return text + VS16;
	// A selector where the recommended form has none (a skin-toned hand, say).
	const bare = text.replaceAll(VS16, '');
	if (bare !== text && oneEmoji().test(bare)) return bare;
	return null;
}

/**
 * The reactions on each thing, by reactionKey: one tally an emoji, in the
 * order each emoji was first put on, and in each, everyone who put it on
 * once, in the order they did.
 */
export function tallies(reactions: readonly Reaction[]): Map<string, Tally[]> {
	const sorted = [...reactions].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
	const out = new Map<string, Tally[]>();
	for (const reaction of sorted) {
		const key = reactionKey(reaction.on, reaction.subject);
		let list = out.get(key);
		if (!list) out.set(key, (list = []));
		let tally = list.find((t) => t.emoji === reaction.emoji);
		if (!tally) list.push((tally = { emoji: reaction.emoji, by: [] }));
		if (!tally.by.includes(reaction.by)) tally.by.push(reaction.by);
	}
	return out;
}

/**
 * Who put an emoji on, in words, for the tally's tooltip and for a screen
 * reader: "You", "Ada and you", "Ada, Bo and 3 others". You are named last,
 * so the others are read first. Someone `nameOf` gives no name for (hidden
 * from the member, src/lib/blocks) is only counted: "Ada and one other".
 */
export function whoReacted(
	by: readonly string[],
	me: string | null | undefined,
	nameOf: (did: string) => string | null,
	shown = 3
): string {
	const others = by.filter((did) => did !== me);
	const named = others.map(nameOf).filter((name): name is string => name !== null);
	const you = !!me && by.includes(me);
	const names = named.slice(0, you ? shown - 1 : shown);
	const rest = others.length - names.length;
	if (rest > 0) names.push(rest === 1 ? 'one other' : `${rest} others`);
	if (you) names.push(names.length ? 'you' : 'You');
	return names.length < 2
		? (names[0] ?? '')
		: `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
