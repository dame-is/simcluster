/**
 * Members to mention in the chat and the forum, as someone types @ and the
 * start of a name or a handle; and, in the chat, members to call there,
 * after @@ (./summons.ts).
 *
 * The list comes from the group's own member list (src/lib/atproto/
 * group.svelte.ts), which the site reads for members anyway. Bluesky's
 * public search, which the Bluesky composer uses, is not asked: it would
 * see who is being looked for in a members-only group, a little at a time.
 * Only members can be mentioned this way, which is also everyone who can
 * read the rooms.
 *
 * Pure, so it can be tested without a browser.
 */

import { completeMention, partialMention, type Partial } from '#lib/bluesky/richtext.ts';
import { mentions } from '#lib/notifications/group.ts';

/** Someone who can be mentioned: their DID, their handle, and the name they go by. */
export type Mentionable = { did: string; handle: string; name: string };

/** A handle that can be written after an @: one the member list has, and not Bluesky's stand-in for a broken one. */
export const usableHandle = (handle: string | undefined): handle is string =>
	!!handle && handle !== 'handle.invalid' && /^[a-z0-9.-]+\.[a-z0-9-]+$/i.test(handle);

/** Each member's handle, in lower case, to their DID: what ./richtext.ts marks as a mention. */
export function membersByHandle(
	members: readonly { did: string; handle?: string }[] | null | undefined
): Map<string, string> {
	const out = new Map<string, string>();
	for (const { did, handle } of members ?? []) {
		if (usableHandle(handle)) out.set(handle.toLowerCase(), did);
	}
	return out;
}

/**
 * The part of a handle someone might type from the middle of: without its
 * last label (".com") and without Bluesky's own ending (".bsky.social"),
 * which nearly everyone shares and so tells nobody apart.
 */
const ownPart = (handle: string) =>
	handle.endsWith('.bsky.social')
		? handle.slice(0, -'.bsky.social'.length)
		: handle.slice(0, Math.max(0, handle.lastIndexOf('.')));

/**
 * How well `person` goes with what is typed: lower is better, null for not
 * at all. A handle or a word of the name that starts with it is a match;
 * so, from two letters on, is one that has it anywhere.
 */
function fit(person: Mentionable, q: string): number | null {
	if (!q) return 2;
	const handle = person.handle.toLowerCase();
	const name = person.name.toLowerCase();
	if (handle.startsWith(q)) return 0;
	if (name.startsWith(q) || name.split(/[\s._-]+/).some((word) => word.startsWith(q))) return 1;
	if (q.length >= 2 && (ownPart(handle).includes(q) || name.includes(q))) return 3;
	return null;
}

/**
 * Up to `limit` people for what has been typed after the @ (`query`, which
 * may be empty): best match first, then people who are already in the
 * thread (`first`, in that order), then by name. `exclude` is left out:
 * the person writing.
 */
export function suggestMembers(
	people: readonly Mentionable[],
	query: string,
	{
		first = [],
		exclude = null,
		limit = 6
	}: { first?: readonly string[]; exclude?: string | null; limit?: number } = {}
): Mentionable[] {
	const q = query.trim().replace(/^@+/, '').toLowerCase();
	const early = new Map(first.map((did, i) => [did, i] as const));
	const scored: { person: Mentionable; score: number; early: number }[] = [];
	for (const person of people) {
		if (person.did === exclude) continue;
		const score = fit(person, q);
		if (score === null) continue;
		scored.push({ person, score, early: early.get(person.did) ?? Infinity });
	}
	scored.sort(
		(a, b) =>
			a.score - b.score ||
			a.early - b.early ||
			a.person.name.localeCompare(b.person.name, undefined, { sensitivity: 'base' }) ||
			(a.person.handle < b.person.handle ? -1 : 1)
	);
	return scored.slice(0, limit).map(({ person }) => person);
}

/** A mention being typed, and whether it calls the person to the chat (`@@`). */
export type Typing = Partial & { summon: boolean };

const HANDLE_CHAR = /[a-zA-Z0-9.-]/;

/**
 * The mention being typed at `caret`, or null: `@` and what follows it, as
 * the Bluesky composer finds it; and with `summons`, `@@` and what follows,
 * which calls the person to the chat. Either starts only where a mention
 * can (the beginning, after a space or an opening bracket).
 */
export function typingAt(text: string, caret: number, summons = false): Typing | null {
	const plain = partialMention(text, caret);
	if (plain) return { ...plain, summon: false };
	if (!summons) return null;
	let at = caret - 1;
	while (at >= 0 && HANDLE_CHAR.test(text[at])) at--;
	if (at < 1 || text[at] !== '@' || text[at - 1] !== '@') return null;
	if (at > 1 && !/[\s(]/.test(text[at - 2])) return null;
	let end = caret;
	while (end < text.length && HANDLE_CHAR.test(text[end])) end++;
	return { start: at - 1, end, query: text.slice(at + 1, end), summon: true };
}

/** `text` with the mention being typed made `@handle` (or `@@handle`) and a space, and where the caret goes. */
export function complete(
	text: string,
	typing: Typing,
	handle: string
): { text: string; caret: number } {
	// The first @ of a call stays where it is, and the second is written over as a mention's @ would be.
	return completeMention(
		text,
		typing.summon ? { ...typing, start: typing.start + 1 } : typing,
		handle
	);
}

/**
 * A draft for answering what `handle` wrote, in a list of replies that does
 * not nest: `@handle` and a space put in front, so the reply says who it
 * answers and they hear of it, unless the draft mentions them already. A
 * draft that is one mention and nothing else, as another Reply button left
 * it, gives way to this one.
 */
export function addressed(draft: string, handle: string): string {
	const mention = `@${handle} `;
	if (/^\s*(@[^\s@]+\s*)?$/.test(draft)) return mention;
	if (mentions(draft, handle)) return draft;
	return mention + draft.trimStart();
}
