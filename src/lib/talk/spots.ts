/**
 * Links to somewhere on this site, in what members write. A link like that
 * is a spot, and RichText shows it as one (./SpotLink.svelte): in the colour
 * of the room it goes to, and named by what is there (the thread's title,
 * who said the line) rather than by its address.
 *
 * Nothing is stored for a spot but the address in the words, as with any
 * link. A link counts as one when it is on this site's own origin: the one
 * the page is served from, or the one the site was built for
 * (`__SITE_ORIGIN__`), so a link copied in production still reads as a spot
 * in a preview built for it.
 *
 * Each thing a spot can name has its address made here too, so the "…"
 * menu's Copy link, the # list in the box and the notifications all write
 * the same addresses that this reads.
 *
 * Pure but for `homes`, so it can be tested without a browser.
 */

import { GAMES } from '#lib/arcade/board.ts';
import { promptById } from '#lib/data/prompts.ts';
import { tidTime } from '#lib/atproto/tid.ts';
import { CHAT_LINES, type Db, type GameId } from '#lib/data/types.ts';
import { anchorOf } from '#lib/forum/tree.ts';
import { snippet } from '#lib/notifications/notes.ts';
import { ABOUT, HOME_NAME, PAGES, SETTINGS, UNLISTED } from '#lib/place.ts';
import { roomForPath, subColor, subroomForPath, type Room, type Subroom } from '#lib/rooms.ts';
import { channelHref, channelInSearch, linesIn, MAIN, roomOf, type ChannelId } from './channels.ts';

export type What =
	| { kind: 'home' }
	| { kind: 'page'; name: string }
	| { kind: 'room' }
	| { kind: 'channel'; channel: ChannelId }
	| { kind: 'line'; anchor: string; channel: ChannelId }
	| { kind: 'thread'; id: string }
	| { kind: 'reply'; thread: string; anchor: string }
	| { kind: 'poll'; id: string }
	| { kind: 'question'; id: string }
	| { kind: 'answer'; question: string; anchor: string }
	| { kind: 'answer-reply'; question: string; anchor: string }
	| { kind: 'game'; game: string }
	| { kind: 'account'; account: string }
	| { kind: 'post' }
	| { kind: 'ask' }
	| { kind: 'album' }
	/** A tape for Create's music board: whole in the link, or on the group's shelf by its id there. */
	| { kind: 'tape'; shelf?: string };

export type Spot = {
	/** The room it is in, or null for Home and the pages that are not rooms. */
	room: Room | null;
	/** The room inside that room, if it is in one (a landmark). */
	sub?: Subroom;
	what: What;
	/** Where it is on the site: the path, the query and the hash, to go to without leaving the tab. */
	path: string;
};

/* ── Addresses ── */

/**
 * An id (`did:plc:…/rkey`) as it goes in an address's query: the colons and
 * the slash stay as they are, since a query may have them, so a copied link
 * can still be read.
 */
const param = (id: string) => id.replace(/[^\w:.~/-]/g, encodeURIComponent);

/**
 * The id of a line's element in the chat, for a link straight to it
 * (`#line-…`), with its characters swapped the way a reply's are in the
 * forum (src/lib/forum/tree.ts).
 */
export const lineAnchor = (id: string) => `line-${id.replaceAll(':', '_').replaceAll('/', '~')}`;

export const lineHref = (id: string, channel: ChannelId = MAIN) =>
	`${channelHref(channel)}#${lineAnchor(id)}`;
export const threadHref = (id: string) => `/forum?thread=${param(id)}`;
/** A reply, in its thread: the forum opens what it is folded under and brings it into view. */
export const replyHref = (thread: string, id: string) => `${threadHref(thread)}#${anchorOf(id)}`;
export const pollHref = (id: string) => `/polls?poll=${param(id)}`;

/** The id of an icebreaker answer's element, for a link straight to it (`#answer-…`), made as a line's is. */
export const answerAnchor = (id: string) =>
	`answer-${id.replaceAll(':', '_').replaceAll('/', '~')}`;
/**
 * An icebreaker answer, under its question. The question is always named,
 * even today's, so the link still goes to the answer once another question
 * is up.
 */
export const answerHref = (question: string, id: string) =>
	`/icebreakers?q=${param(question)}#${answerAnchor(id)}`;

/** A reply under an icebreaker answer, by the question and the reply's id: its anchor is a forum reply's. */
export const answerReplyHref = (question: string, id: string) =>
	`/icebreakers?q=${param(question)}#${anchorOf(id)}`;

/* ── Reading a link ── */

/** This site's origins. Outside a browser, only the one it was built for, if there is one. */
export function homes(): string[] {
	const out = new Set<string>();
	if (typeof location !== 'undefined') out.add(location.origin);
	if (__SITE_ORIGIN__) out.add(__SITE_ORIGIN__);
	return [...out];
}

/** Part of an address, percent-decoded where it can be and as written where it can't. */
function decoded(raw: string): string {
	try {
		return decodeURIComponent(raw);
	} catch {
		return raw;
	}
}

/**
 * A path as the site has it now: one at an address a room had before (`was`
 * in src/lib/rooms.ts), at the room's own. A room inside a room comes first,
 * so the Whiteboard's old address goes to the board and not to the front of
 * Create, which has the same old address.
 */
function nowAt(pathname: string): string {
	for (const one of [subroomForPath(pathname), roomForPath(pathname)]) {
		if (one?.was && (pathname === one.was || pathname.startsWith(`${one.was}/`))) {
			return `${one.path}${pathname.slice(one.was.length)}`;
		}
	}
	return pathname;
}

/**
 * The spot a link goes to, or null when it goes somewhere else: another
 * site, or a part of this one that is not a place (a share card's picture,
 * where signing in comes back to). `homes` are this site's origins.
 */
export function spotOf(href: string, homes: readonly string[]): Spot | null {
	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	if (!homes.includes(url.origin)) return null;

	const path = `${nowAt(url.pathname)}${url.search}${url.hash}`;
	const parts = url.pathname.split('/').filter(Boolean);
	if (!parts.length) return { room: null, what: { kind: 'home' }, path };

	const room = roomForPath(url.pathname);
	if (!room) {
		const page = [ABOUT, SETTINGS, ...PAGES, ...UNLISTED].find((p) => p.path === `/${parts[0]}`);
		return page && parts.length === 1
			? { room: null, what: { kind: 'page', name: page.name }, path }
			: null;
	}

	const sub = subroomForPath(url.pathname) ?? undefined;
	const query = url.searchParams;
	const hash = decoded(url.hash.slice(1));
	const at = (what: What): Spot => ({ room, ...(sub ? { sub } : {}), what, path });

	switch (room.id) {
		case 'chat': {
			const channel = channelInSearch(query);
			if (hash.startsWith('line-')) return at({ kind: 'line', anchor: hash, channel });
			if (channel !== MAIN) return at({ kind: 'channel', channel });
			break;
		}
		case 'forum': {
			const thread = query.get('thread');
			if (thread && hash.startsWith('reply-')) return at({ kind: 'reply', thread, anchor: hash });
			if (thread) return at({ kind: 'thread', id: thread });
			break;
		}
		case 'polls': {
			const poll = query.get('poll');
			if (poll) return at({ kind: 'poll', id: poll });
			break;
		}
		case 'icebreakers': {
			const question = query.get('q');
			if (question && hash.startsWith('answer-'))
				return at({ kind: 'answer', question, anchor: hash });
			if (question && hash.startsWith('reply-'))
				return at({ kind: 'answer-reply', question, anchor: hash });
			if (question) return at({ kind: 'question', id: question });
			break;
		}
		case 'arcade':
			if (parts[1]) return at({ kind: 'game', game: parts[1] });
			break;
		case 'directory':
			if (parts[1]) return at({ kind: 'account', account: decoded(parts[1]) });
			break;
		case 'feed':
			if (query.get('post')) return at({ kind: 'post' });
			break;
		case 'redthat':
			if (query.get('post')) return at({ kind: 'post' });
			break;
		case 'rainshare':
			if (query.get('ask')) return at({ kind: 'ask' });
			break;
		case 'photos':
			if (query.get('album')) return at({ kind: 'album' });
			break;
		// Create, whose id is the Whiteboard's (src/lib/rooms.ts).
		case 'whiteboard':
			if (sub?.id === 'music' && query.get('tape')) return at({ kind: 'tape' });
			if (sub?.id === 'music' && query.get('shelf')) {
				return at({ kind: 'tape', shelf: query.get('shelf')! });
			}
			break;
	}
	return at({ kind: 'room' });
}

/* ── Naming it ── */

/** What the rooms know, for naming what a spot points at. */
export type Known = Pick<
	Db,
	'messages' | 'threads' | 'replies' | 'polls' | 'questions' | 'answers' | 'answerReplies'
> &
	Partial<Pick<Db, 'tapes'>>;

export type Label = {
	/** Where it is ("Forum"), said before what it is; null when what it is says it already. */
	where: string | null;
	/** What it is: the thread's title, who said the line and what they said, the room's name. */
	what: string;
	/** The colour it is shown in: the room's ink, a landmark's, or the site's accent for the rest. */
	ink: string;
	/** Whether what it points at is not there to go to: deleted, taken down, older than the chat keeps, or never there. */
	gone: boolean;
};

/**
 * How a spot is named, from what the rooms hold now. Something the rooms
 * do not have is named by what kind of thing it is until they have been
 * read through (`settled`), since it may only not have been read yet; after
 * that it is gone, and says so. What stands as a stub, for someone hidden
 * from the member (src/lib/blocks), is named only as hidden.
 */
export function labelOf(spot: Spot, known: Known, settled = false): Label {
	const { room, sub, what } = spot;
	const ink = sub ? subColor(sub) : (room?.color ?? 'var(--text-accent)');
	const where = sub?.name ?? room?.name ?? null;
	const named = (text: string): Label => ({ where, what: text, ink, gone: false });
	const missing = (kind: string, gone: string): Label =>
		settled ? { where, what: gone, ink, gone: true } : named(kind);

	switch (what.kind) {
		case 'home':
			return { ...named(HOME_NAME), where: null };
		case 'page':
			return { ...named(what.name), where: null };
		case 'room':
			return { ...named(where ?? HOME_NAME), where: null };
		case 'channel':
			return { ...named(`${roomOf(what.channel).name} chat`), where: null };
		case 'line': {
			const line = known.messages.find((m) => lineAnchor(m.id) === what.anchor);
			// A line out of the chat room's own channel says whose chat it is in.
			const channel = line?.channel ?? what.channel;
			const said = channel === MAIN ? where : `${roomOf(channel).name} chat`;
			if (line?.veil) return { ...named('A hidden line'), where: said };
			if (line) return { ...named(`${line.by.name}: ${snippet(line.text, 80)}`), where: said };
			const gone = olderThanKept(what.anchor, channel, known)
				? 'Line too old to show'
				: 'Line not found';
			return { ...missing('A line', gone), where: said };
		}
		case 'thread': {
			const thread = known.threads.find((t) => t.id === what.id);
			if (thread?.veil) return named('A hidden thread');
			return thread ? named(thread.title) : missing('A thread', 'Thread not found');
		}
		case 'reply': {
			const thread = known.threads.find((t) => t.id === what.thread);
			const reply = known.replies.find((r) => anchorOf(r.id) === what.anchor);
			if (!thread) return missing('A reply', 'Reply not found');
			const title = thread.veil ? 'a hidden thread' : `“${thread.title}”`;
			if (reply?.veil) return named(`A hidden reply in ${title}`);
			if (reply) return named(`${reply.by.name}’s reply in ${title}`);
			return missing(`A reply in ${title}`, `Reply not found in ${title}`);
		}
		case 'poll': {
			const poll = known.polls.find((p) => p.id === what.id);
			if (poll?.veil) return named('A hidden poll');
			return poll ? named(poll.question) : missing('A poll', 'Poll not found');
		}
		case 'question': {
			const question = promptById(what.id, known.questions);
			return question ? named(question.text) : missing('A question', 'Question not found');
		}
		case 'answer': {
			const question = promptById(what.question, known.questions);
			if (!question) return missing('An answer', 'Answer not found');
			const asked = `“${snippet(question.text, 80)}”`;
			const answer = known.answers.find(
				(a) => a.prompt === question.id && answerAnchor(a.id) === what.anchor
			);
			if (answer) return named(`${answer.by.name}’s answer to ${asked}`);
			return missing(`An answer to ${asked}`, `Answer to ${asked} not found`);
		}
		case 'answer-reply': {
			const question = promptById(what.question, known.questions);
			if (!question) return missing('A reply', 'Reply not found');
			const asked = `“${snippet(question.text, 80)}”`;
			const reply = known.answerReplies.find((r) => anchorOf(r.id) === what.anchor);
			const answer = reply && known.answers.find((a) => a.id === reply.answer);
			if (!reply || answer?.prompt !== question.id)
				return missing(
					`A reply under an answer to ${asked}`,
					`Reply under an answer to ${asked} not found`
				);
			if (reply.veil) return named(`A hidden reply under ${answer.by.name}’s answer to ${asked}`);
			return named(`${reply.by.name}’s reply under ${answer.by.name}’s answer to ${asked}`);
		}
		case 'game':
			// The games are written into the site, so one that is not among them is never there.
			if (Object.hasOwn(GAMES, what.game)) return named(GAMES[what.game as GameId].name);
			return { where, what: 'Game not found', ink, gone: true };
		case 'account':
			return named(what.account.startsWith('did:') ? 'An account' : `@${what.account}`);
		case 'post':
			return named('A post');
		case 'ask':
			return named('An ask');
		case 'album':
			// Its albums are in a pool opened only in its room, so it can't be named from here.
			return named('An album');
		case 'tape': {
			// One in a link is whole in the link (src/lib/create/link.ts), and is not opened out to name it.
			if (!what.shelf) return named('A tape');
			const entry = known.tapes?.find((tape) => tape.id === what.shelf);
			if (!entry) return missing('A tape', 'Tape not on the shelf now');
			return named(`“${snippet(entry.tape.name, 80)}” by ${entry.by.name}`);
		}
	}
}

/**
 * Whether a chat line, by its anchor, is older than the oldest line the
 * rooms keep in its channel, where that channel is keeping as many as it
 * can: then it was let go for its age, not deleted. Its record key is a
 * TID, which carries when it was made.
 */
function olderThanKept(anchor: string, channel: ChannelId, known: Known): boolean {
	const kept = linesIn(known.messages, channel);
	const oldest = kept[0];
	if (!oldest || kept.length < CHAT_LINES) return false;
	const made = tidTime(anchor.slice(anchor.lastIndexOf('~') + 1));
	return made !== null && made < oldest.at;
}
