/**
 * What happened in the group's rooms that someone would want to hear about,
 * worked out from what the rooms already read (src/lib/data/store.svelte.ts).
 * Nothing more is fetched and nothing is written: every member's browser
 * reads the same records, so each can work out its own notifications.
 *
 * About you: replies to your threads, to your replies in the forum, and
 * comments on your polls, and later ones where you have replied or
 * commented; votes in your polls, and your polls and the ones you voted in
 * closing; upvotes on your Lab projects; answers to your icebreaker
 * questions, and your question coming up; someone beating your best in the
 * arcade; your handle in the chat, or in a thread or a reply in the forum.
 * A reply that could be more than one of these is the one most about you:
 * a mention, then a reply to you, then a reply to your thread.
 *
 * From around the group: new threads, polls and Lab projects.
 *
 * Nothing from anyone hidden from the member is said (src/lib/blocks): what
 * stands in the rooms as a stub is no notification, and a thread or poll
 * that is a stub is called "a hidden thread" or "a hidden poll", without
 * its title or question.
 *
 * What several people did to one thing on one day is one notification
 * ("Ada and Bo voted in your poll"). Only the last 30 days are looked at.
 *
 * Pure, so it can be tested without a browser.
 */

import { bestFor, GAMES } from '#lib/arcade/board.ts';
import { standing } from '#lib/data/polls.ts';
import { dayOf, rotation } from '#lib/data/prompts.ts';
import type { Author, Db, GameId, Poll } from '#lib/data/types.ts';
import { anchorOf } from '#lib/forum/tree.ts';
import { dayKey, snippet, type Note } from './notes.ts';

const DAY = 86_400_000;

/** How far back the rooms are looked through. */
export const WINDOW_MS = 30 * DAY;

/** The most notifications from the rooms kept at once. */
export const MOST = 100;

export type GroupOptions = {
	now: number;
	/** The member's handle, for finding them mentioned in the chat and the forum. */
	handle?: string | null;
	/** What to call someone known only by their DID (a voter). */
	nameOf?: (did: string) => string;
	/** The time zone, as getTimezoneOffset gives it, for gathering by day. For tests. */
	offset?: number;
};

/** One thing that happened, before what happened together is gathered up. */
type Event = Omit<Note, 'id' | 'who' | 'count' | 'source'> & {
	/** What it is about: events with the same key on the same day are gathered into one. */
	key: string;
	by: Author | null;
};

const forumHref = (id: string) => `/forum?thread=${encodeURIComponent(id)}`;
/** A reply, in its thread: the forum opens what it is folded under and brings it into view. */
const replyHref = (thread: string, reply: string) => `${forumHref(thread)}#${anchorOf(reply)}`;
const pollHref = (id: string) => `/polls?poll=${encodeURIComponent(id)}`;
const questionHref = (id: string) => `/icebreakers?q=${encodeURIComponent(id)}`;

/** What a closed poll came to, in a line. */
function outcome(poll: Poll): string {
	if (!poll.votes.length) return 'Nobody voted.';
	const { leaders, shares } = standing(poll);
	const votes = `${poll.votes.length} ${poll.votes.length === 1 ? 'vote' : 'votes'}`;
	if (leaders.length === 1) {
		const share = shares[leaders[0]];
		return `${poll.options[leaders[0]]} won${share === null ? '' : `, with ${share}%`}. ${votes}.`;
	}
	const names = new Intl.ListFormat('en', { type: 'conjunction' }).format(
		leaders.map((i) => poll.options[i])
	);
	return `${names} tied. ${votes}.`;
}

/** Whether `text` mentions `@handle`, as a word of its own. */
export function mentions(text: string, handle: string | null | undefined): boolean {
	if (!handle) return false;
	const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(^|[^\\w@.-])@${escaped}(?![\\w-]|\\.[\\w-])`, 'i').test(text);
}

/** The notifications for member `me` from what the rooms hold. */
export function groupNotes(db: Db, me: string, options: GroupOptions): Note[] {
	const { now, handle } = options;
	const nameOf = options.nameOf ?? ((did: string) => `${did.slice(0, 18)}…`);
	const since = now - WINDOW_MS;
	const recent = (at: number) => at > since && at <= now;
	const events: Event[] = [];
	const add = (event: Event) => {
		if (recent(event.at)) events.push(event);
	};

	// ── The forum ──
	const threads = new Map(db.threads.map((t) => [t.id, t]));
	const authorOf = new Map(db.replies.map((r) => [r.id, r.by.id]));
	const firstReply = new Map<string, number>();
	for (const reply of db.replies) {
		if (reply.by.id !== me) continue;
		firstReply.set(reply.thread, Math.min(reply.at, firstReply.get(reply.thread) ?? Infinity));
	}
	for (const reply of db.replies) {
		const thread = threads.get(reply.thread);
		if (!thread || reply.by.id === me || reply.veil) continue;
		/** A thread that is a stub is named without its title. */
		const where = (verb: string) => (thread.veil ? `${verb} a hidden thread` : verb);
		const base = {
			at: reply.at,
			by: reply.by,
			subject: thread.veil ? '' : snippet(thread.title, 80),
			quote: snippet(reply.body),
			href: replyHref(thread.id, reply.id),
			room: 'forum' as const,
			personal: true
		};
		if (mentions(reply.body, handle)) {
			add({
				...base,
				key: `mention ${reply.id}`,
				kind: 'mention',
				verb: where('mentioned you in')
			});
		} else if (reply.parent !== null && authorOf.get(reply.parent) === me) {
			add({
				...base,
				key: `reply-to-you ${thread.id}`,
				kind: 'reply-to-you',
				verb: where('replied to you in')
			});
		} else if (thread.by.id === me) {
			add({ ...base, key: `reply ${thread.id}`, kind: 'reply', verb: 'replied to your thread' });
		} else if ((firstReply.get(thread.id) ?? Infinity) < reply.at) {
			add({
				...base,
				key: `also-reply ${thread.id}`,
				kind: 'also-reply',
				verb: where('also replied in')
			});
		}
	}
	for (const thread of db.threads) {
		if (thread.by.id === me || thread.veil) continue;
		// A new thread is news from around the group, unless it mentions you.
		const mentioned = mentions(`${thread.title}\n${thread.body}`, handle);
		add({
			key: `${mentioned ? 'mention' : 'thread'} ${thread.id}`,
			kind: mentioned ? 'mention' : 'thread',
			at: thread.at,
			by: thread.by,
			verb: mentioned ? 'mentioned you in a new thread' : 'started a thread',
			subject: snippet(thread.title, 80),
			quote: snippet(thread.body),
			href: forumHref(thread.id),
			room: 'forum',
			personal: mentioned
		});
	}

	// ── Polls ──
	const polls = new Map(db.polls.map((p) => [p.id, p]));
	const firstComment = new Map<string, number>();
	for (const comment of db.comments) {
		if (comment.by.id !== me) continue;
		firstComment.set(
			comment.poll,
			Math.min(comment.at, firstComment.get(comment.poll) ?? Infinity)
		);
	}
	for (const comment of db.comments) {
		const poll = polls.get(comment.poll);
		if (!poll || comment.by.id === me || comment.veil) continue;
		const base = {
			at: comment.at,
			by: comment.by,
			subject: poll.veil ? '' : snippet(poll.question, 80),
			quote: snippet(comment.body),
			href: pollHref(poll.id),
			room: 'polls' as const,
			personal: true
		};
		if (poll.by.id === me) {
			add({ ...base, key: `comment ${poll.id}`, kind: 'comment', verb: 'commented on your poll' });
		} else if ((firstComment.get(poll.id) ?? Infinity) < comment.at) {
			add({
				...base,
				key: `also-comment ${poll.id}`,
				kind: 'also-comment',
				verb: poll.veil ? 'also commented on a hidden poll' : 'also commented on'
			});
		}
	}
	for (const poll of db.polls) {
		if (poll.veil) continue;
		const subject = snippet(poll.question, 80);
		const href = pollHref(poll.id);
		const voted = poll.votes.some((v) => v.by === me);
		if (poll.by.id === me) {
			for (const vote of poll.votes) {
				if (vote.by === me || vote.at === undefined) continue;
				add({
					key: `votes ${poll.id}`,
					kind: 'votes',
					at: vote.at,
					by: { id: vote.by, name: nameOf(vote.by) },
					verb: 'voted in your poll',
					subject,
					href,
					room: 'polls',
					personal: true
				});
			}
		} else {
			add({
				key: `poll ${poll.id}`,
				kind: 'poll',
				at: poll.at,
				by: poll.by,
				verb: 'asked the group',
				subject,
				href,
				room: 'polls',
				personal: false
			});
		}
		if (poll.closes !== null && (poll.by.id === me || voted)) {
			add({
				key: `poll-closed ${poll.id}`,
				kind: 'poll-closed',
				at: poll.closes,
				by: null,
				verb: poll.by.id === me ? 'Your poll has closed' : 'A poll you voted in has closed',
				subject,
				quote: outcome(poll),
				href,
				room: 'polls',
				personal: true
			});
		}
	}

	// ── The Lab ──
	for (const experiment of db.experiments) {
		const subject = snippet(experiment.title, 80);
		if (experiment.by.id === me) {
			for (const vote of experiment.voted ?? []) {
				if (vote.by === me) continue;
				add({
					key: `upvotes ${experiment.id}`,
					kind: 'upvotes',
					at: vote.at,
					by: { id: vote.by, name: nameOf(vote.by) },
					verb: 'upvoted your project',
					subject,
					href: '/lab',
					room: 'lab',
					personal: true
				});
			}
		} else {
			add({
				key: `experiment ${experiment.id}`,
				kind: 'experiment',
				at: experiment.at,
				by: experiment.by,
				verb: 'added to the Lab',
				subject,
				quote: experiment.about ? snippet(experiment.about) : undefined,
				href: '/lab',
				room: 'lab',
				personal: false
			});
		}
	}

	// ── Icebreakers ──
	const mine = db.questions.filter((q) => q.by?.id === me);
	if (mine.length) {
		const ids = new Map(mine.map((q) => [q.id, q]));
		for (const answer of db.answers) {
			const question = ids.get(answer.prompt);
			if (!question || answer.by.id === me) continue;
			add({
				key: `answer ${question.id}`,
				kind: 'answer',
				at: answer.at,
				by: answer.by,
				verb: 'answered your question',
				subject: snippet(question.text, 80),
				quote: snippet(answer.text),
				href: questionHref(question.id),
				room: 'icebreakers',
				personal: true
			});
		}
		const today = dayOf(now);
		const offset = options.offset ?? new Date(now).getTimezoneOffset();
		for (const turn of rotation(db.questions, today).asked) {
			const question = ids.get(turn.prompt.id);
			if (!question) continue;
			add({
				key: `question-up ${question.id} ${turn.day}`,
				kind: 'question-up',
				// Midnight where the member is, at the start of the date it came up.
				at: Math.min(now, turn.day * DAY + offset * 60_000),
				by: null,
				verb:
					turn.day === today
						? 'Your question is today’s icebreaker'
						: 'Your question was the day’s icebreaker',
				subject: snippet(question.text, 80),
				href: questionHref(question.id),
				room: 'icebreakers',
				personal: true
			});
		}
	}

	// ── The arcade ──
	for (const game of Object.keys(GAMES) as GameId[]) {
		const best = bestFor(db.scores, game, me);
		if (!best) continue;
		const { better, name, path, show } = GAMES[game];
		for (const score of db.scores) {
			if (score.game !== game || score.by.id === me || score.at <= best.at) continue;
			if (better === 'higher' ? score.value <= best.value : score.value >= best.value) continue;
			add({
				key: `beat ${game}`,
				kind: 'beat',
				at: score.at,
				by: score.by,
				verb: `beat your best at ${name}`,
				subject: `${show(score.value)}, against your ${show(best.value)}`,
				href: path,
				room: 'arcade',
				personal: true
			});
		}
	}

	// ── The chat ──
	for (const message of db.messages) {
		if (message.by.id === me || message.veil || !mentions(message.text, handle)) continue;
		add({
			key: `mention ${message.id}`,
			kind: 'mention',
			at: message.at,
			by: message.by,
			verb: 'mentioned you in the chat',
			quote: snippet(message.text),
			href: '/chat',
			room: 'chat',
			personal: true
		});
	}

	return gather(events, options.offset).slice(0, MOST);
}

/**
 * Events with the same key on the same day, as one notification each: the
 * people latest first, each once, and the latest one's words and subject.
 * Newest first.
 */
function gather(events: Event[], offset?: number): Note[] {
	const groups = new Map<string, Event[]>();
	for (const event of events) {
		const id = `group ${event.key} ${dayKey(event.at, offset)}`;
		const list = groups.get(id);
		if (list) list.push(event);
		else groups.set(id, [event]);
	}
	const notes: Note[] = [];
	for (const [id, list] of groups) {
		list.sort((a, b) => b.at - a.at);
		const latest = list[0];
		const who = new Map<string, Author>();
		for (const event of list) if (event.by && !who.has(event.by.id)) who.set(event.by.id, event.by);
		notes.push({
			id,
			source: 'group',
			kind: latest.kind,
			at: latest.at,
			who: [...who.values()].map(({ id: did, name }) => ({ id: did, name })),
			count: who.size,
			verb: latest.verb,
			subject: latest.subject,
			quote: latest.quote,
			href: latest.href,
			room: latest.room,
			personal: latest.personal
		});
	}
	return notes.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
}
