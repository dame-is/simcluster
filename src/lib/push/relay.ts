/**
 * Who a member's write in the rooms should reach on their phone
 * (docs/push.md, "The rooms"). The rooms are members-only, so the consumer,
 * which sends the pushes, can't read them. Instead the browser that wrote
 * the line or comment works out who it is about, by the same rules
 * the bell uses (src/lib/notifications/group.ts), and hands over who, why and
 * where, never the words.
 *
 * One write tells each person once, for the reason most about them: being
 * called to the chat, then mentioned, then replied to, then a comment on
 * their poll. The writer is never told. A poke (src/lib/poke) tells the one
 * person poked, and not which room it came from.
 */

import type { Db } from '#lib/data/types.ts';
import { mentions, pollHref } from '#lib/notifications/group.ts';
import { POKE_PATH } from '#lib/poke/poke.ts';
import type { ChannelId } from '#lib/talk/channels.ts';
import { usableHandle } from '#lib/talk/handle.ts';
import { lineHref } from '#lib/talk/spots.ts';
import { calls } from '#lib/talk/summons.ts';
import { MOST_RELAYED, type RelayItem, type RelayReason, type RelayRoom } from './config.ts';

/** What a member wrote, as the rooms tell it once their server has kept it. */
export type Written =
	| { kind: 'message'; id: string; text: string; channel: ChannelId; parent: string | null }
	| { kind: 'comment'; id: string; poll: string; body: string }
	| { kind: 'poke'; id: string; to: string };

type Member = { did: string; handle?: string };

export function relayItems(
	written: Written,
	db: Db,
	members: readonly Member[],
	me: string
): RelayItem[] {
	const told = new Map<string, RelayItem>();
	const tell = (to: string | undefined, why: RelayReason, room: RelayRoom, path: string) => {
		if (!to || to === me || told.has(to) || told.size >= MOST_RELAYED) return;
		told.set(to, { ref: written.id, to, why, room, path });
	};
	const named = members.filter((m) => usableHandle(m.handle)) as Required<Member>[];
	const byName = (text: string, room: RelayRoom, path: string) => {
		if (room === 'chat') {
			for (const m of named) if (calls(text, m.handle)) tell(m.did, 'call', room, path);
		}
		for (const m of named) if (mentions(text, m.handle)) tell(m.did, 'mention', room, path);
	};

	switch (written.kind) {
		case 'message': {
			const path = lineHref(written.id, written.channel);
			byName(written.text, 'chat', path);
			// A line's id starts with its writer's DID, so whose line this answers is known even when
			// the line is older than the chat keeps, as the bell knows it.
			if (written.parent !== null) tell(written.parent.split('/')[0], 'reply', 'chat', path);
			break;
		}
		case 'comment': {
			const path = pollHref(written.poll);
			byName(written.body, 'polls', path);
			const poll = db.polls.find((p) => p.id === written.poll);
			tell(poll?.by.id, 'comment', 'polls', path);
			break;
		}
		case 'poke':
			tell(written.to, 'poke', 'floor', POKE_PATH);
			break;
	}
	return [...told.values()];
}
