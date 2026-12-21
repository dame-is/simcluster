/**
 * Moderation, as the group's admins and moderators see it: what their roles
 * let them do, the group host's answers about reports, and what a label or
 * a report is about, in words. Nothing here makes a request, so it can be
 * tested on its own; src/lib/atproto/moderation.svelte.ts makes them.
 *
 * Atmosphere Groups puts moderation in two places (the spec's "Moderation"):
 *
 * - Labels. The group writes a `com.atproto.label.record` in its own repo,
 *   in the same space as what it labels, and deletes it to take the label
 *   back. The rooms leave out what the group labels `!hide` or `!takedown`.
 * - The queue. A member reports an account or a record as themselves; the
 *   host keeps it as a subject, open or resolved, with tags, notes and a
 *   history of what was done about it, for the group's moderators to read.
 */

import { anchorOf } from '#lib/forum/tree.ts';
import { snippet } from '#lib/notifications/notes.ts';
import { COLLECTIONS, ROOMS_SPACE } from './config.ts';
import type { Standing } from './group.svelte.ts';
import { idOf, parseUri } from './addresses.ts';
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
 * What the host's answer about the person says they may do. The host names
 * the spaces each member may label in (`labelSpaces`); where it does not,
 * the `label` action is taken to cover the rooms. Everything else is an
 * action in the host's own words: `mod.read`, `mod.resolve`, `eject`.
 */
export function powersOf(standing: Standing | null | undefined): Powers {
	if (!standing?.member) return NO_POWERS;
	const can = new Set(standing.actions);
	return {
		hide: standing.labelSpaces.length
			? standing.labelSpaces.includes(ROOMS_SPACE)
			: can.has('label'),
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

/** What to call a reason type, including one the site does not know. */
export function reasonName(type: string): string {
	return REASONS.find((reason) => reason.type === type)?.name ?? 'Another reason';
}

/** A subject in the moderation queue: an account or a record that has been reported. */
export type Subject = {
	/** An account's DID, or a record's URI. */
	subject: string;
	cid?: string;
	status: 'open' | 'resolved';
	/** How many reports it has had. */
	reports: number;
	/** The moderators' own tags. */
	tags: string[];
	created: number;
	updated: number;
};

const obj = (v: unknown): Record<string, unknown> | null =>
	v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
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

/** A subject's history from the host's answer (`org.atgrp.mod.querySubjectHistory`), checked. */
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

/** One thing done about a subject, in a line: "Reported as spam", "Resolved", "Hidden". */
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

/** What a subject names: an account, a record in the rooms, or something else. */
export type About =
	| { kind: 'account'; did: string }
	| { kind: 'room'; repo: string; collection: string; rkey: string; id: string }
	| { kind: 'elsewhere' };

export function aboutOf(subject: string): About {
	if (/^did:[a-z]+:[a-zA-Z0-9._:%-]+$/.test(subject)) return { kind: 'account', did: subject };
	const at = parseUri(subject);
	return at ? { kind: 'room', ...at, id: idOf(at.repo, at.rkey) } : { kind: 'elsewhere' };
}

/** Something in the rooms, in words: what it is, what it says, and where it is. */
export type Gist = {
	/** What it is: "A line in the chat", "A reply in the forum". */
	what: string;
	/** What it says, cut short, or empty when it says nothing (an upvote, say). */
	says: string;
	/** Where it is in the site, when it has a place of its own. */
	href: string | null;
	/** Whose it is. */
	by: string;
	/** When it was written, as milliseconds. */
	at: number | null;
};

type Valid = NonNullable<ReturnType<typeof check>>;

/** A record in the rooms, in words, for a list of what is hidden or reported. */
export function gistOf(valid: Valid, max = 200): Gist {
	const { repo, rkey } = valid.rec;
	const id = idOf(repo, rkey);
	const at = time((valid.value as { createdAt?: unknown }).createdAt);
	const base = { by: repo, at };
	const cut = (s: string) => snippet(s, max);
	switch (valid.kind) {
		case 'message':
			return { ...base, what: 'A line in the chat', says: cut(valid.value.text), href: '/chat' };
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
				what: 'A project in the Lab',
				says: cut([valid.value.title, valid.value.about].filter(Boolean).join('. ')),
				href: '/lab'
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
		case 'drawing': {
			const n = valid.value.strokes.length;
			return {
				...base,
				what: 'A drawing on the whiteboard',
				says: `${n} ${n === 1 ? 'stroke' : 'strokes'}`,
				href: '/create/whiteboard'
			};
		}
		case 'poem':
			return {
				...base,
				what: 'A poem in Post Poetry',
				says: cut(
					[valid.value.name, valid.value.text.replace(/\s*\n\s*/g, ' / ')]
						.filter(Boolean)
						.join('. ')
				),
				href: `/create/poetry?poem=${encodeURIComponent(id)}`
			};
		case 'score':
			return {
				...base,
				what: 'An arcade score',
				says: '',
				href: `/arcade/${valid.value.game}`
			};
		case 'vote':
			return valid.value.emoji === undefined
				? { ...base, what: 'An upvote in the Lab', says: '', href: '/lab' }
				: { ...base, what: 'A reaction', says: valid.value.emoji, href: null };
		case 'ballot':
			return { ...base, what: 'A vote in a poll', says: '', href: null };
		case 'presence':
			return { ...base, what: 'Where someone is', says: '', href: null };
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
