/**
 * Moderation, as the group's admins and moderators see it: what their roles
 * let them do, the group host's answers about reports, and what a label or
 * a report is about, in words. Nothing here makes a request;
 * ./moderation.svelte.ts makes them.
 *
 * Atmosphere Groups (the spec's "Moderation") has labels, which the group
 * writes in its own repo in the same space as what they label, and a queue,
 * where the host keeps what members report as subjects, open or resolved.
 * It also makes a subject of whatever the group labels, reported or not.
 */

import { shelfHref } from '#lib/create/group.ts';
import { obj } from '#lib/data/json.ts';
import { anchorOf } from '#lib/forum/tree.ts';
import { snippet } from '#lib/notifications/notes.ts';
import { channelHref, channelName, channelOf, MAIN } from '#lib/talk/channels.ts';
import { lineGist } from '#lib/talk/pictures.ts';
import { COLLECTIONS, GRAIN, RAINSHARE, REDTHAT, ROOMS_SPACE } from './config.ts';
import type { Standing } from './group.svelte.ts';
import { idOf, parseIn, parseUri, type Address } from './addresses.ts';
import { PIN, REMOVES, type Label } from './labels.ts';
import type { check } from './records.ts';

/* ── Who may do what ── */

/** What a member's roles let them do for the group, from what the host says about them. */
export type Powers = {
	/** Hide things in the rooms, and show them again: labels in the rooms space. */
	hide: boolean;
	/** Read the queue of reports, and what was done about each. */
	read: boolean;
	/** Resolve a report or open it again, tag it, and add a note. */
	resolve: boolean;
	/** Put a member out of the group. */
	eject: boolean;
};

export const NO_POWERS: Powers = Object.freeze({
	hide: false,
	read: false,
	resolve: false,
	eject: false
});

/**
 * Whether their roles let them label in one of the group's spaces, which is
 * what hiding something there takes. Where the host does not name the spaces
 * they may label in (`labelSpaces`), the `label` action is taken to cover
 * them all.
 */
export function mayLabel(standing: Standing | null | undefined, space: string): boolean {
	if (!standing?.member) return false;
	return standing.labelSpaces.length
		? standing.labelSpaces.includes(space)
		: standing.actions.includes('label');
}

/** What the host's answer about the person says they may do. */
export function powersOf(standing: Standing | null | undefined): Powers {
	if (!standing?.member) return NO_POWERS;
	const can = new Set(standing.actions);
	return {
		hide: mayLabel(standing, ROOMS_SPACE),
		read: can.has('mod.read'),
		resolve: can.has('mod.resolve'),
		eject: can.has('eject')
	};
}

/** Whether someone may do anything for the group at all, which is what lets them into the back room. */
export const moderates = (powers: Powers) =>
	powers.hide || powers.read || powers.resolve || powers.eject;

/* ── Reports ── */

const DEFS = 'org.atgrp.mod.defs';

/** Why something is reported, as the spec's reason types, in the words the report form uses. */
export const REASONS = [
	{ type: `${DEFS}#reasonRude`, name: 'Rude or hateful', line: 'Harassing, hateful, or cruel.' },
	{ type: `${DEFS}#reasonSpam`, name: 'Spam', line: 'Spam, or promotion nobody asked for.' },
	{
		type: `${DEFS}#reasonMisleading`,
		name: 'Misleading',
		line: 'Misleading, pretending to be someone, or a scam.'
	},
	{
		type: `${DEFS}#reasonNsfw`,
		name: 'Unwanted sexual or graphic content',
		line: 'Not something the rooms are for, or not marked as such.'
	},
	{ type: `${DEFS}#reasonViolation`, name: 'Breaks a rule', line: 'One of the group’s rules.' },
	{ type: `${DEFS}#reasonOther`, name: 'Something else', line: 'Say what in the box below.' }
] as const;

export type ReasonType = (typeof REASONS)[number]['type'];

export function reasonName(type: string): string {
	return REASONS.find((reason) => reason.type === type)?.name ?? 'Another reason';
}

/** A subject in the moderation queue: an account or a record that has been reported. */
export type Subject = {
	/** An account's DID, or a record's URI. */
	subject: string;
	cid?: string;
	status: 'open' | 'resolved';
	reports: number;
	/** The moderators' own tags. */
	tags: string[];
	created: number;
	updated: number;
};

const text = (v: unknown, max = 20_000) =>
	typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : undefined;
const time = (v: unknown) => {
	const at = typeof v === 'string' ? Date.parse(v) : NaN;
	return Number.isFinite(at) ? at : null;
};
const tagList = (v: unknown) =>
	(Array.isArray(v) ? v : []).filter(
		(tag): tag is string => typeof tag === 'string' && /^[a-z-]{1,128}$/.test(tag)
	);
const cursorOf = (answer: unknown) => text(obj(answer)?.cursor, 2048);

/** The queue from the host's answer (`org.atgrp.mod.querySubjects`), checked: what does not fit is left out. */
export function readSubjects(answer: unknown): { subjects: Subject[]; cursor?: string } {
	const list = obj(answer)?.subjects;
	const subjects = (Array.isArray(list) ? list : []).flatMap((raw): Subject[] => {
		const s = obj(raw);
		const subject = text(s?.subject, 8192);
		const created = time(s?.createdAt);
		const updated = time(s?.updatedAt);
		if (!s || !subject || created === null || updated === null) return [];
		if (s.status !== 'open' && s.status !== 'resolved') return [];
		return [
			{
				subject,
				...(text(s.cid, 256) ? { cid: text(s.cid, 256) } : {}),
				status: s.status,
				reports:
					typeof s.reportCount === 'number' && Number.isSafeInteger(s.reportCount)
						? Math.max(0, s.reportCount)
						: 0,
				tags: tagList(s.tags),
				created,
				updated
			}
		];
	});
	const cursor = cursorOf(answer);
	return cursor ? { subjects, cursor } : { subjects };
}

/** One thing done about a subject, as its history lists it. */
export type ModEvent = {
	id: string;
	at: number;
	/** Who did it, when the host says: it may keep that back, to protect reporters and moderators. */
	by?: string;
	what:
		| { kind: 'report'; reason: string; text?: string }
		| { kind: 'appeal'; note?: string }
		| { kind: 'status'; status: 'open' | 'resolved'; note?: string }
		| { kind: 'tags'; add: string[]; remove: string[] }
		| { kind: 'label'; val: string; deleted: boolean }
		| { kind: 'eject' }
		| { kind: 'other' };
};

function eventOf(raw: unknown): ModEvent['what'] {
	const e = obj(raw);
	switch (e?.$type) {
		case `${DEFS}#reportEvent`:
			return {
				kind: 'report',
				reason: typeof e.reasonType === 'string' ? e.reasonType : `${DEFS}#reasonOther`,
				...(text(e.reason) ? { text: text(e.reason) } : {})
			};
		case `${DEFS}#appealEvent`:
			return { kind: 'appeal', ...(text(e.note) ? { note: text(e.note) } : {}) };
		case `${DEFS}#statusEvent`:
			if (e.status !== 'open' && e.status !== 'resolved') return { kind: 'other' };
			return { kind: 'status', status: e.status, ...(text(e.note) ? { note: text(e.note) } : {}) };
		case `${DEFS}#tagEvent`:
			return { kind: 'tags', add: tagList(e.add), remove: tagList(e.remove) };
		case `${DEFS}#labelEvent`:
			return typeof e.val === 'string'
				? { kind: 'label', val: e.val, deleted: e.deleted === true }
				: { kind: 'other' };
		case `${DEFS}#ejectEvent`:
			return { kind: 'eject' };
		default:
			return { kind: 'other' };
	}
}

export function readHistory(answer: unknown): { events: ModEvent[]; cursor?: string } {
	const list = obj(answer)?.events;
	const events = (Array.isArray(list) ? list : []).flatMap((raw): ModEvent[] => {
		const e = obj(raw);
		const id = text(e?.eventId, 512);
		const at = time(e?.createdAt);
		if (!e || !id || at === null) return [];
		const by = text(e.createdBy, 2048);
		return [{ id, at, ...(by?.startsWith('did:') ? { by } : {}), what: eventOf(e.event) }];
	});
	const cursor = cursorOf(answer);
	return cursor ? { events, cursor } : { events };
}

/** In a line: "Reported: spam", "Resolved", "Hidden". */
export function eventLine(what: ModEvent['what']): string {
	switch (what.kind) {
		case 'report':
			return `Reported: ${reasonName(what.reason).toLowerCase()}`;
		case 'appeal':
			return 'Appealed';
		case 'status':
			return what.status === 'resolved'
				? what.note
					? 'Resolved, with a note'
					: 'Resolved'
				: what.note
					? 'A note'
					: 'Opened again';
		case 'tags': {
			const parts = [
				what.add.length ? `tagged ${what.add.join(', ')}` : '',
				what.remove.length ? `untagged ${what.remove.join(', ')}` : ''
			].filter(Boolean);
			const line = parts.join(', ') || 'Tags changed';
			return line[0].toUpperCase() + line.slice(1);
		}
		case 'label':
			if (REMOVES.has(what.val)) return what.deleted ? 'Shown again' : 'Hidden';
			if (what.val === PIN) return what.deleted ? 'Unpinned' : 'Pinned';
			return what.deleted ? `Label ${what.val} taken off` : `Labelled ${what.val}`;
		case 'eject':
			return 'Put out of the group';
		default:
			return 'Something the site doesn’t know how to say';
	}
}

/* ── What a label or a report is about ── */

/**
 * The rooms that keep what is written in them in a space of their own
 * (./pool.svelte.ts), by the room's id, with that space.
 */
const POOLS = {
	redthat: REDTHAT.space,
	photos: GRAIN.space,
	rainshare: RAINSHARE.space
} as const;

export type PoolRoom = keyof typeof POOLS;

/** A record in one of those rooms: which room, and which record. */
export type InPool = Address & { kind: 'pool'; room: PoolRoom; id: string };

/** What a subject names: an account, a record in the rooms or in a room's own space, or something else. */
export type About =
	| { kind: 'account'; did: string }
	| (Address & { kind: 'room'; id: string })
	| InPool
	| { kind: 'elsewhere' };

export function aboutOf(subject: string): About {
	if (/^did:[a-z]+:[a-zA-Z0-9._:%-]+$/.test(subject)) return { kind: 'account', did: subject };
	const at = parseUri(subject);
	if (at) return { kind: 'room', ...at, id: idOf(at.repo, at.rkey) };
	for (const room of Object.keys(POOLS) as PoolRoom[]) {
		const there = parseIn(POOLS[room], subject);
		if (there) return { kind: 'pool', room, ...there, id: idOf(there.repo, there.rkey) };
	}
	return { kind: 'elsewhere' };
}

/**
 * The space something is in, by its address, where the site can hide it: the
 * rooms, or a room's own space. A label goes in the space of what it labels,
 * and signing in as the group asks for labels in those (MODERATE_SCOPES in
 * ./config.ts). Null for an account, and for anything elsewhere.
 */
export function hidesIn(subject: string): string | null {
	const about = aboutOf(subject);
	if (about.kind === 'pool') return POOLS[about.room];
	return about.kind === 'room' ? ROOMS_SPACE : null;
}

export type Gist = {
	/** What it is: "A line in the chat", "A reply in the forum". */
	what: string;
	/** What it says, cut short, or empty when it says nothing (an upvote, say). */
	says: string;
	/** Where it is in the site, when it has a place of its own. */
	href: string | null;
	by: string;
	/** When it was written, as milliseconds. */
	at: number | null;
};

type Valid = NonNullable<ReturnType<typeof check>>;

export function gistOf(valid: Valid, max = 200): Gist {
	const { repo, rkey } = valid.rec;
	const id = idOf(repo, rkey);
	const at = time((valid.value as { createdAt?: unknown }).createdAt);
	const base = { by: repo, at };
	const cut = (s: string) => snippet(s, max);
	switch (valid.kind) {
		case 'message': {
			const channel = channelOf(valid.value.channel) ?? MAIN;
			return {
				...base,
				what: `A line in ${channelName(channel)}`,
				says: cut(lineGist({ text: valid.value.text, pictures: valid.value.images })),
				href: channelHref(channel)
			};
		}
		case 'thread':
			return {
				...base,
				what: 'A thread in the forum',
				says: cut(`${valid.value.title}. ${valid.value.body}`),
				href: `/forum?thread=${encodeURIComponent(id)}`
			};
		case 'reply': {
			const on = parseUri(valid.value.thread);
			const onId = on ? idOf(on.repo, on.rkey) : null;
			if (on?.collection === COLLECTIONS.poll && onId) {
				return {
					...base,
					what: 'A comment on a poll',
					says: cut(valid.value.body),
					href: `/polls?poll=${encodeURIComponent(onId)}`
				};
			}
			if (on?.collection === COLLECTIONS.answer) {
				return {
					...base,
					what: 'A reply to an icebreaker answer',
					says: cut(valid.value.body),
					href: '/icebreakers'
				};
			}
			return {
				...base,
				what: 'A reply in the forum',
				says: cut(valid.value.body),
				href: onId ? `/forum?thread=${encodeURIComponent(onId)}#${anchorOf(id)}` : '/forum'
			};
		}
		case 'experiment':
			return {
				...base,
				// The Lab has closed, so there is no page to go to.
				what: 'A project from the Lab',
				says: cut([valid.value.title, valid.value.about].filter(Boolean).join('. ')),
				href: null
			};
		case 'poll':
			return {
				...base,
				what: 'A poll',
				says: cut(valid.value.question),
				href: `/polls?poll=${encodeURIComponent(id)}`
			};
		case 'answer':
			return {
				...base,
				what: 'An icebreaker answer',
				says: cut(valid.value.text),
				href: '/icebreakers'
			};
		case 'question':
			return {
				...base,
				what: 'An icebreaker question',
				says: cut(valid.value.text),
				href: '/icebreakers'
			};
		case 'note':
			return {
				...base,
				what: 'A note on the whiteboard',
				says: cut(valid.value.text),
				href: '/create/whiteboard'
			};
		case 'tape':
			return {
				...base,
				what: 'A tape on the shelf in Create',
				says: cut(valid.value.name),
				href: shelfHref(id)
			};
		case 'drawing': {
			const n = valid.value.strokes.length;
			return {
				...base,
				what: 'A drawing on the whiteboard',
				says: `${n} ${n === 1 ? 'stroke' : 'strokes'}`,
				href: '/create/whiteboard'
			};
		}
		case 'score':
			return {
				...base,
				what: 'An arcade score',
				says: '',
				href: `/arcade/${valid.value.game}`
			};
		case 'vote':
			return valid.value.emoji === undefined
				? { ...base, what: 'An upvote from the Lab', says: '', href: null }
				: { ...base, what: 'A reaction', says: valid.value.emoji, href: null };
		case 'ballot':
			return { ...base, what: 'A vote in a poll', says: '', href: null };
		case 'presence':
			return { ...base, what: 'Where someone is', says: '', href: null };
	}
}

/** The start of some words in a record nobody has checked: as much as a line of it could show. */
const words = (v: unknown) => (typeof v === 'string' ? v.slice(0, 4000).trim() : '');

/**
 * The id of the record of this kind that another points at: by its address
 * in the space, or by a plain at:// one, which is how Grain's records name
 * one another.
 */
function pointedAt(room: PoolRoom, uri: unknown, collection: string): string | null {
	if (typeof uri !== 'string') return null;
	const at =
		parseIn(POOLS[room], uri) ?? parseIn(POOLS[room], uri.replace('at://', `${POOLS[room]}/`));
	return at?.collection === collection ? idOf(at.repo, at.rkey) : null;
}

/**
 * What a record in a room's own space is, and what it says, for the back
 * room. `value` is the record as that space hands it back, or nothing where
 * it isn't there or hasn't been read. Any member can write one by hand, so
 * nothing in it is taken to be the kind it should be.
 */
export function poolGist(about: InPool, value: unknown, max = 200): Gist {
	const { room, collection, repo, id } = about;
	const v = obj(value) ?? {};
	const at = time(v.createdAt);
	const said = (...parts: unknown[]) => snippet(parts.map(words).filter(Boolean).join('. '), max);
	const gist = (what: string, says: string, href: string | null): Gist => ({
		what,
		says,
		href,
		by: repo,
		at
	});
	switch (room) {
		case 'redthat': {
			const post = (of: string) => `/redthat?post=${encodeURIComponent(of)}`;
			if (collection === REDTHAT.collections.post)
				return gist('A post on redth.at', said(v.title, v.text), post(id));
			if (collection === REDTHAT.collections.comment) {
				const on = pointedAt(room, obj(obj(v.reply)?.root)?.uri, REDTHAT.collections.post);
				return gist(
					'A comment on redth.at',
					said(v.text),
					on ? `${post(on)}#${anchorOf(id)}` : '/redthat'
				);
			}
			return gist('Something on redth.at', '', '/redthat');
		}
		case 'photos': {
			const album = (of: string) => `/photos?album=${encodeURIComponent(of)}`;
			if (collection === GRAIN.collections.gallery)
				return gist('An album in Photos', said(v.title, v.description), album(id));
			if (collection === GRAIN.collections.comment) {
				const on = pointedAt(room, v.subject, GRAIN.collections.gallery);
				return gist('A comment on an album', said(v.text), on ? album(on) : '/photos');
			}
			return gist('Something in Photos', '', '/photos');
		}
		case 'rainshare': {
			const { seed, delivery, comment } = RAINSHARE.collections;
			const ask = (of: string | null) =>
				of ? `/rainshare?ask=${encodeURIComponent(of)}` : '/rainshare';
			const on = ask(pointedAt(room, obj(v.seed)?.uri, seed));
			if (collection === seed) return gist('An ask on Rainshare', said(v.title, v.spec), ask(id));
			if (collection === delivery)
				return gist('Work turned in on Rainshare', said(v.url ?? v.pull, v.note), on);
			if (collection === comment) return gist('A comment on Rainshare', said(v.text), on);
			return gist('Something on Rainshare', '', '/rainshare');
		}
	}
}

/** Something the group has hidden, with every label that hides it: showing it again takes them all off. */
export type Hidden = { uri: string; labels: Label[]; at: number };

/** What the group has hidden in the rooms, latest first, from the labels that still stand. */
export function hiddenOf(labels: readonly Label[]): Hidden[] {
	const by = new Map<string, Hidden>();
	for (const label of labels) {
		if (!REMOVES.has(label.val)) continue;
		const held = by.get(label.uri);
		if (held) {
			held.labels.push(label);
			held.at = Math.max(held.at, label.at);
		} else {
			by.set(label.uri, { uri: label.uri, labels: [label], at: label.at });
		}
	}
	return [...by.values()].sort((a, b) => b.at - a.at);
}
