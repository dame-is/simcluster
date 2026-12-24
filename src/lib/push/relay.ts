/**
 * Who a member's write in the rooms should reach while they are away
 * (docs/push.md, "The rooms"). The rooms are members-only, so the consumer,
 * which sends the pushes and messages, can't read them. Instead the browser
 * that wrote it works out who it is about, by the same rules the bell uses
 * (src/lib/notifications/group.ts), and hands over who, why and where, never
 * the words. It says which room it was in as well, and what sort of thing it
 * was, for whoever asked for everything there.
 *
 * One write tells each person once, for the reason most about them: being
 * called to the chat, then mentioned, then replied to, then a reply to their
 * answer or a comment on their poll. The writer is never told.
 *
 * A report is passed on the same way, to the group's admins and moderators:
 * that something was reported and in which room, and nothing of what it was,
 * whose, or who reported it (docs/push.md, "Reports").
 */

import { aboutOf } from '#lib/atproto/moderation.ts';
import { moderatorsAmong } from '#lib/atproto/roles.ts';
import { tid } from '#lib/atproto/tid.ts';
import type { Db } from '#lib/data/types.ts';
import { mentions, pollHref } from '#lib/notifications/group.ts';
import type { ChannelId } from '#lib/talk/channels.ts';
import { usableHandle } from '#lib/talk/handle.ts';
import { answerReplyHref, lineHref } from '#lib/talk/spots.ts';
import { calls } from '#lib/talk/summons.ts';
import {
	MOST_RELAYED,
	REPORT_ROOMS,
	type AboutItem,
	type News,
	type RelayRoom,
	type ReportItem,
	type ReportRoom
} from './config.ts';

/** What a member wrote, as the rooms tell it once their server has kept it. */
export type Written =
	| { kind: 'message'; id: string; text: string; channel: ChannelId; parent: string | null }
	| { kind: 'comment'; id: string; poll: string; body: string }
	| { kind: 'answer-reply'; id: string; answer: string; body: string; parent: string | null }
	/** Something about nobody, which is still something new in its room. */
	| ({ kind: 'other'; id: string } & News);

/** The room that has something new in it, and what: for a line in the chat, its channel. */
export function newsOf(written: Written): News {
	switch (written.kind) {
		case 'message':
			return { room: 'chat', what: written.channel };
		case 'comment':
			return { room: 'polls', what: 'comment' };
		case 'answer-reply':
			return { room: 'icebreakers', what: 'reply' };
		case 'other': {
			const { room, what } = written;
			return { room, what } as News;
		}
	}
}

type Member = { did: string; handle?: string };

export function relayItems(
	written: Written,
	db: Db,
	members: readonly Member[],
	me: string
): AboutItem[] {
	const told = new Map<string, AboutItem>();
	const tell = (to: string | undefined, why: AboutItem['why'], room: RelayRoom, path: string) => {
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
		case 'answer-reply': {
			const answer = db.answers.find((a) => a.id === written.answer);
			if (!answer) break;
			const path = answerReplyHref(answer.prompt, written.id);
			byName(written.body, 'icebreakers', path);
			// A reply's id starts with its writer's DID, as a line's does.
			if (written.parent !== null) tell(written.parent.split('/')[0], 'reply', 'icebreakers', path);
			tell(answer.by.id, 'answer-reply', 'icebreakers', path);
			break;
		}
	}
	return [...told.values()];
}

/** The room something reported is in: a room's own space says so, and anything else goes by its page (`gistOf`). */
function reportRoom(subject: string, href: string | null): ReportRoom {
	const about = aboutOf(subject);
	if (about.kind === 'pool') return about.room;
	const first = href?.split(/[/?#]/)[1];
	return REPORT_ROOMS.find((room) => room === first) ?? 'backroom';
}

/**
 * Who to tell that this member has reported something: the group's admins
 * and moderators, but not whoever the report is about, nor the member. The
 * consumer tells each person once for each `ref`, so that is a new one every
 * time, and says nothing of what was reported.
 */
export function reportItems(
	report: { subject: string; href: string | null },
	members: readonly { did: string; roles: readonly string[] }[],
	me: string,
	now: number
): ReportItem[] {
	const about = aboutOf(report.subject);
	const whose =
		about.kind === 'account' ? about.did : about.kind === 'elsewhere' ? null : about.repo;
	const ref = `${me}/${tid(now)}`;
	const room = reportRoom(report.subject, report.href);
	return moderatorsAmong(members)
		.filter((did) => did !== me && did !== whose)
		.slice(0, MOST_RELAYED)
		.map((to) => ({ ref, to, why: 'report', room, path: '/backroom' }));
}
