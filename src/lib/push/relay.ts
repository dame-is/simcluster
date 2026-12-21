/**
 * Who a member's write in the rooms should reach on their phone
 * (docs/push.md, "The rooms"). The rooms are members-only, so the consumer,
 * which sends the pushes, can't read them. Instead the browser that wrote
 * the line, thread or reply works out who it is about, by the same rules
 * the bell uses (src/lib/notifications/group.ts), and asks for each of them
 * to be told. It hands over who, why and where, never the words.
 *
 * One write tells each person once, for the reason most about them: being
 * called to the chat, then mentioned, then replied to, then a reply in
 * their thread or a comment on their poll. The writer is never told.
 *
 * Pure, so it can be tested.
 */

import type { Db } from '#lib/data/types.ts';
import { forumHref, mentions, pollHref, replyHref } from '#lib/notifications/group.ts';
import { usableHandle } from '#lib/talk/mentions.ts';
import { calls } from '#lib/talk/summons.ts';
import { MOST_RELAYED, type RelayItem, type RelayReason, type RelayRoom } from './config.ts';

/** What a member wrote, as the rooms tell it once their server has kept it. */
export type Written =
	| { kind: 'message'; id: string; text: string }
	| { kind: 'thread'; id: string; title: string; body: string }
	| { kind: 'reply'; id: string; thread: string; parent: string | null; body: string }
	| { kind: 'comment'; id: string; poll: string; body: string };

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
		case 'message':
			byName(written.text, 'chat', '/chat');
			break;
		case 'thread':
			byName(`${written.title}\n${written.body}`, 'forum', forumHref(written.id));
			break;
		case 'reply': {
			const path = replyHref(written.thread, written.id);
			byName(written.body, 'forum', path);
			if (written.parent !== null) {
				const parent = db.replies.find((r) => r.id === written.parent);
				tell(parent?.by.id, 'reply', 'forum', path);
			}
			const thread = db.threads.find((t) => t.id === written.thread);
			tell(thread?.by.id, 'thread-reply', 'forum', path);
			break;
		}
		case 'comment': {
			const path = pollHref(written.poll);
			byName(written.body, 'polls', path);
			const poll = db.polls.find((p) => p.id === written.poll);
			tell(poll?.by.id, 'comment', 'polls', path);
			break;
		}
	}
	return [...told.values()];
}
