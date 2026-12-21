/**
 * Links to somewhere on this site, written in the chat or the forum: a
 * room, a thread, a reply in one, a line in the chat, a poll, a game, an
 * account in the Directory. A link like that is a spot, and RichText shows
 * it as one (./SpotLink.svelte): in the colour of the room it goes to, and
 * named by what is there (the thread's title, who said the line) rather
 * than by its address.
 *
 * Nothing is stored for a spot but the address in the words, as with any
 * link. A link counts as one when it is on this site's own origin: the one
 * the page is served from, and the one the site was built for
 * (`__SITE_ORIGIN__`), so a link copied in production still reads as a
 * spot in a preview built for it.
 *
 * Each thing a spot can name has its address made here too, so the "…"
 * menu's Copy link, the # list in the box and the notifications all write
 * the same addresses that this reads.
 *
 * Pure but for `homes`, so it can be tested without a browser.
 */

import { GAMES } from '#lib/arcade/board.ts';
import { promptById } from '#lib/data/prompts.ts';
import type { Db, GameId } from '#lib/data/types.ts';
import { anchorOf } from '#lib/forum/tree.ts';
import { snippet } from '#lib/notifications/notes.ts';
import { ABOUT, HOME_NAME, PAGES, UNLISTED } from '#lib/place.ts';
import { roomById, subColor, subroomForPath, type Room, type Subroom } from '#lib/rooms.ts';

/** What a spot names, inside the room it is in. */
export type What =
	| { kind: 'home' }
	| { kind: 'page'; name: string }
	| { kind: 'room' }
	| { kind: 'line'; anchor: string }
	| { kind: 'thread'; id: string }
	| { kind: 'reply'; thread: string; anchor: string }
	| { kind: 'poll'; id: string }
	| { kind: 'question'; id: string }
	| { kind: 'game'; game: string }
	| { kind: 'account'; account: string }
	| { kind: 'post' }
	| { kind: 'ask' };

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
 * (`#line-…`). Its characters are swapped the way a reply's are in the
 * forum (src/lib/forum/tree.ts).
 */
export const lineAnchor = (id: string) => `line-${id.replaceAll(':', '_').replaceAll('/', '~')}`;

/** A line in the chat. */
export const lineHref = (id: string) => `/chat#${lineAnchor(id)}`;
/** A thread in the forum. */
export const threadHref = (id: string) => `/forum?thread=${param(id)}`;
/** A reply, in its thread: the forum opens what it is folded under and brings it into view. */
export const replyHref = (thread: string, id: string) => `${threadHref(thread)}#${anchorOf(id)}`;
/** A poll. */
export const pollHref = (id: string) => `/polls?poll=${param(id)}`;

/* ── Reading a link ── */

/**
 * This site's origins: the one the page is served from, and the one it was
 * built for. Outside a browser, only the second, if there is one.
 */
export function homes(): string[] {
	const out = new Set<string>();
	if (typeof location !== 'undefined') out.add(location.origin);
	if (__SITE_ORIGIN__) out.add(__SITE_ORIGIN__);
	return [...out];
}

/** A hash as written in an address, without its # and percent-decoded where it can be. */
function hashOf(url: URL): string {
	const raw = url.hash.slice(1);
	try {
		return decodeURIComponent(raw);
	} catch {
		return raw;
	}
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

	const path = `${url.pathname}${url.search}${url.hash}`;
	const parts = url.pathname.split('/').filter(Boolean);
	if (!parts.length) return { room: null, what: { kind: 'home' }, path };

	const room = roomById(parts[0]);
	if (!room) {
		const page = [ABOUT, ...PAGES, ...UNLISTED].find((p) => p.path === `/${parts[0]}`);
		return page && parts.length === 1
			? { room: null, what: { kind: 'page', name: page.name }, path }
			: null;
	}

	const sub = subroomForPath(url.pathname) ?? undefined;
	const query = url.searchParams;
	const hash = hashOf(url);
	const at = (what: What): Spot => ({ room, ...(sub ? { sub } : {}), what, path });

	switch (room.id) {
		case 'chat':
			if (hash.startsWith('line-')) return at({ kind: 'line', anchor: hash });
			break;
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
			if (question) return at({ kind: 'question', id: question });
			break;
		}
		case 'arcade':
			if (parts[1]) return at({ kind: 'game', game: parts[1] });
			break;
		case 'directory':
			if (parts[1]) return at({ kind: 'account', account: decodeURIComponent(parts[1]) });
			break;
		case 'feed':
			if (query.get('post')) return at({ kind: 'post' });
			break;
		case 'rainshare':
			if (query.get('ask')) return at({ kind: 'ask' });
			break;
	}
	return at({ kind: 'room' });
}

/* ── Naming it ── */

/** What the rooms know, for naming what a spot points at. */
export type Known = Pick<Db, 'messages' | 'threads' | 'replies' | 'polls' | 'questions'>;

export type Label = {
	/** Where it is ("Forum"), said before what it is; null when what it is says it already. */
	where: string | null;
	/** What it is: the thread's title, who said the line and what they said, the room's name. */
	what: string;
	/** The colour it is shown in: the room's ink, a landmark's, or the site's accent for the rest. */
	ink: string;
};

/**
 * How a spot is named, from what the rooms hold now. Something the rooms
 * do not have (deleted, taken down, older than the chat keeps, or not read
 * yet) is named by what kind of thing it is.
 */
export function labelOf(spot: Spot, known: Known): Label {
	const { room, sub, what } = spot;
	const ink = sub ? subColor(sub) : (room?.color ?? 'var(--text-accent)');
	const where = sub?.name ?? room?.name ?? null;
	const named = (text: string): Label => ({ where, what: text, ink });

	switch (what.kind) {
		case 'home':
			return { where: null, what: HOME_NAME, ink };
		case 'page':
			return { where: null, what: what.name, ink };
		case 'room':
			return { where: null, what: where ?? HOME_NAME, ink };
		case 'line': {
			const line = known.messages.find((m) => lineAnchor(m.id) === what.anchor);
			return named(line ? `${line.by.name}: ${snippet(line.text, 80)}` : 'A line');
		}
		case 'thread': {
			const thread = known.threads.find((t) => t.id === what.id);
			return named(thread ? thread.title : 'A thread');
		}
		case 'reply': {
			const thread = known.threads.find((t) => t.id === what.thread);
			const reply = known.replies.find((r) => anchorOf(r.id) === what.anchor);
			if (!thread) return named('A reply');
			const title = `“${thread.title}”`;
			return named(reply ? `${reply.by.name}’s reply in ${title}` : `A reply in ${title}`);
		}
		case 'poll': {
			const poll = known.polls.find((p) => p.id === what.id);
			return named(poll ? poll.question : 'A poll');
		}
		case 'question':
			return named(promptById(what.id, known.questions)?.text ?? 'A question');
		case 'game':
			return named(Object.hasOwn(GAMES, what.game) ? GAMES[what.game as GameId].name : 'A game');
		case 'account':
			return named(what.account.startsWith('did:') ? 'An account' : `@${what.account}`);
		case 'post':
			return named('A post');
		case 'ask':
			return named('An ask');
	}
}
