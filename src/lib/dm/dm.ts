/**
 * Bluesky messages, as the site and the consumer agree on them
 * (docs/messages.md): what someone can be messaged about, and how the
 * consumer answers an ask. The consumer has its own copy of the kinds
 * (consumer/lib/dm/words.ts), and its tests check the two agree. Pure, so it
 * can be tested; dm.svelte.ts does the asking.
 */

export const MESSAGE_KINDS = ['rooms', 'announcements'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

const STANDINGS = ['new', 'ok', 'follow', 'off', 'blocked', 'gone', 'stopped'] as const;

/**
 * How things stand with someone: `ok`, or why nothing reaches them. `new` is
 * nothing sent yet, `follow` that they take messages only from people they
 * follow, `off` that they take none, `stopped` that they replied STOP.
 */
export type MessageStanding = (typeof STANDINGS)[number];

/** What someone has on. No kinds is off. */
export type Messaged = { kinds: MessageKind[]; standing: MessageStanding };

/** Everything someone can choose: nobody outside the group is mentioned in its rooms. */
export const offered = (member: boolean): MessageKind[] =>
	member ? [...MESSAGE_KINDS] : ['announcements'];

/** The consumer's answer, read with care: null while there is none, `failed` when it couldn't be done. */
export function readAnswer(raw: unknown): Messaged | 'failed' | null {
	if (raw === null || raw === undefined) return null;
	if (typeof raw !== 'object') return 'failed';
	const { kinds, standing } = raw as Record<string, unknown>;
	if (!Array.isArray(kinds)) return 'failed';
	return {
		kinds: MESSAGE_KINDS.filter((k) => kinds.includes(k)),
		standing: STANDINGS.find((s) => s === standing) ?? 'new'
	};
}

/** A handle fit to show and to link to, or null: the sender's comes from the database. */
export const readHandle = (raw: unknown): string | null =>
	typeof raw === 'string' && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(raw) && raw.length <= 253
		? raw
		: null;
