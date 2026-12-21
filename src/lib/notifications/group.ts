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
 * questions, and your question coming up; replies to your icebreaker
 * answers, and later ones under an answer you replied to; someone beating
 * your best in the arcade; replies to your lines of chat; your handle in a
 * room's channel of chat, in a
 * thread or a reply in the forum, or in a reply to an answer, and being
 * called to a channel (`@@`, src/lib/talk/summons.ts); reactions to your
 * lines of chat, to your threads and replies, and to your answers and
 * replies to answers. Each line of chat links to itself in its channel in
 * the chat room (src/lib/talk/channels.ts).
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

import { bestFor, GAMES, showScore } from '#lib/arcade/board.ts';
import { MODES } from '#lib/arcade/modes.ts';
import { standing } from '#lib/data/polls.ts';
import { dayOf, promptById, rotation } from '#lib/data/prompts.ts';
import type { Answer, Author, Db, GameId, Poll, Score, TypingMode } from '#lib/data/types.ts';
import { anchorOf } from '#lib/forum/tree.ts';
import { channelName } from '#lib/talk/channels.ts';
import { answerHref, answerReplyHref, lineHref } from '#lib/talk/spots.ts';
import { calls } from '#lib/talk/summons.ts';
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

export const forumHref = (id: string) => `/forum?thread=${encodeURIComponent(id)}`;
/** A reply, in its thread: the forum opens what it is folded under and brings it into view. */
export const replyHref = (thread: string, reply: string) =>
	`${forumHref(thread)}#${anchorOf(reply)}`;
export const pollHref = (id: string) => `/polls?poll=${encodeURIComponent(id)}`;
const questionHref = (id: string) => `/icebreakers?q=${encodeURIComponent(id)}`;

/** What a closed poll came to, in a line (src/lib/away says it too). */
export function outcome(poll: Poll): string {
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

/** Whether `text` mentions `@handle` (or calls `@@handle` to the chat), as a word of its own. */
export function mentions(text: string, handle: string | null | undefined): boolean {
	if (!handle) return false;
	const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(^|[^\\w@.-])@@?${escaped}(?![\\w-]|\\.[\\w-])`, 'i').test(text);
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

	// Replies to answers: to yours, to your replies under one, and later ones under an answer you
	// replied to.
	const answers = new Map(db.answers.map((a) => [a.id, a]));
	const answerReplyAuthor = new Map(db.answerReplies.map((r) => [r.id, r.by.id]));
	/** What the question an answer answers says, in a few words. */
	const askedIn = (answer: Answer) => {
		const question = promptById(answer.prompt, db.questions);
		return question ? snippet(question.text, 80) : undefined;
	};
	/** Whose answer it is, after "under": yours, the one replying's own, or someone else's by name. */
	const whose = (answer: Answer, by: string) =>
		answer.by.id === me ? 'your' : answer.by.id === by ? 'their' : `${answer.by.name}’s`;
	const firstAnswerReply = new Map<string, number>();
	for (const reply of db.answerReplies) {
		if (reply.by.id !== me) continue;
		firstAnswerReply.set(
			reply.answer,
			Math.min(reply.at, firstAnswerReply.get(reply.answer) ?? Infinity)
		);
	}
	for (const reply of db.answerReplies) {
		const answer = answers.get(reply.answer);
		if (!answer || reply.by.id === me || reply.veil) continue;
		const base = {
			at: reply.at,
			by: reply.by,
			subject: askedIn(answer),
			quote: snippet(reply.body),
			href: answerReplyHref(answer.prompt, reply.id),
			room: 'icebreakers' as const,
			personal: true
		};
		if (mentions(reply.body, handle)) {
			add({
				...base,
				key: `mention ${reply.id}`,
				kind: 'mention',
				verb: `mentioned you in a reply under ${whose(answer, reply.by.id)} answer to`
			});
		} else if (reply.parent !== null && answerReplyAuthor.get(reply.parent) === me) {
			add({
				...base,
				key: `reply-to-you ${answer.id}`,
				kind: 'reply-to-you',
				verb: `replied to you under ${whose(answer, reply.by.id)} answer to`
			});
		} else if (answer.by.id === me) {
			add({
				...base,
				key: `answer-reply ${answer.id}`,
				kind: 'answer-reply',
				verb: 'replied to your answer to'
			});
		} else if ((firstAnswerReply.get(answer.id) ?? Infinity) < reply.at) {
			add({
				...base,
				key: `also-answer-reply ${answer.id}`,
				kind: 'also-answer-reply',
				verb: `also replied under ${whose(answer, reply.by.id)} answer to`
			});
		}
	}

	// ── The arcade ──
	const held = new Map<string, Score | null>();
	/** My best at a game, or at one way of playing it, worked out once. */
	const bests = (game: GameId, mode?: TypingMode) => {
		const key = `${game} ${mode ?? ''}`;
		if (!held.has(key)) held.set(key, bestFor(db.scores, game, me, mode));
		return held.get(key) ?? null;
	};
	for (const game of Object.keys(GAMES) as GameId[]) {
		const { better, name, path } = GAMES[game];
		for (const score of db.scores) {
			if (score.game !== game || score.by.id === me) continue;
			// Each way of playing has a board of its own, so a score is held against mine at the same one.
			const best = bests(game, score.mode);
			if (!best || score.at <= best.at) continue;
			if (better === 'higher' ? score.value <= best.value : score.value >= best.value) continue;
			const how = score.mode ? ` in ${MODES[score.mode].name}` : '';
			add({
				key: score.mode ? `beat ${game} ${score.mode}` : `beat ${game}`,
				kind: 'beat',
				at: score.at,
				by: score.by,
				verb: `beat your best at ${name}`,
				subject: `${showScore(game, score.value, score.mode)}${how}, against your ${showScore(game, best.value, score.mode)}`,
				href: path,
				room: 'arcade',
				personal: true
			});
		}
	}

	// ── The rooms' channels of chat ──
	// A line's id starts with its writer's DID, so a reply to a line of yours is known even when that
	// line is older than the chat keeps.
	const yours = me ? `${me}/` : null;
	for (const message of db.messages) {
		if (message.by.id === me || message.veil) continue;
		const where = channelName(message.channel);
		const base = {
			at: message.at,
			by: message.by,
			quote: snippet(message.text),
			href: lineHref(message.id, message.channel),
			room: message.channel,
			personal: true
		};
		if (mentions(message.text, handle)) {
			const called = calls(message.text, handle);
			add({
				...base,
				key: `mention ${message.id}`,
				kind: called ? 'summon' : 'mention',
				verb: called ? `called you to ${where}` : `mentioned you in ${where}`
			});
		} else if (yours && message.parent?.startsWith(yours)) {
			add({
				...base,
				key: `reply-to-you ${message.parent}`,
				kind: 'reply-to-you',
				verb: `replied to you in ${where}`
			});
		}
	}

	// ── Reactions to what you wrote, one notification an emoji ──
	const yourLines = new Map(db.messages.filter((m) => m.by.id === me).map((m) => [m.id, m]));
	const yourThreads = new Map(db.threads.filter((t) => t.by.id === me).map((t) => [t.id, t]));
	const yourReplies = new Map(db.replies.filter((r) => r.by.id === me).map((r) => [r.id, r]));
	const yourAnswers = new Map(db.answers.filter((a) => a.by.id === me).map((a) => [a.id, a]));
	const yourAnswerReplies = new Map(
		db.answerReplies.filter((r) => r.by.id === me).map((r) => [r.id, r])
	);
	for (const reaction of db.reactions) {
		if (reaction.by === me || reaction.veil) continue;
		const base = {
			key: `reaction ${reaction.on} ${reaction.subject} ${reaction.emoji}`,
			kind: 'reaction',
			at: reaction.at,
			by: { id: reaction.by, name: nameOf(reaction.by) },
			personal: true
		};
		if (reaction.on === 'message') {
			const line = yourLines.get(reaction.subject);
			if (!line) continue;
			add({
				...base,
				verb: `reacted ${reaction.emoji} to your line in ${channelName(line.channel)}`,
				quote: snippet(line.text),
				href: lineHref(line.id, line.channel),
				room: line.channel
			});
		} else if (reaction.on === 'thread') {
			const thread = yourThreads.get(reaction.subject);
			if (!thread) continue;
			add({
				...base,
				verb: `reacted ${reaction.emoji} to your thread`,
				subject: snippet(thread.title, 80),
				href: forumHref(thread.id),
				room: 'forum'
			});
		} else if (reaction.on === 'answer') {
			const answer = yourAnswers.get(reaction.subject);
			if (!answer) continue;
			add({
				...base,
				verb: `reacted ${reaction.emoji} to your answer to`,
				subject: askedIn(answer),
				quote: snippet(answer.text),
				href: answerHref(answer.prompt, answer.id),
				room: 'icebreakers'
			});
		} else if (yourReplies.has(reaction.subject)) {
			const reply = yourReplies.get(reaction.subject)!;
			const thread = threads.get(reply.thread);
			if (!thread) continue;
			add({
				...base,
				verb: `reacted ${reaction.emoji} to your reply in`,
				subject: snippet(thread.title, 80),
				quote: snippet(reply.body),
				href: replyHref(thread.id, reply.id),
				room: 'forum'
			});
		} else {
			const reply = yourAnswerReplies.get(reaction.subject);
			const answer = reply && answers.get(reply.answer);
			if (!reply || !answer) continue;
			add({
				...base,
				verb: `reacted ${reaction.emoji} to your reply under ${whose(answer, reaction.by)} answer to`,
				subject: askedIn(answer),
				quote: snippet(reply.body),
				href: answerReplyHref(answer.prompt, reply.id),
				room: 'icebreakers'
			});
		}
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
