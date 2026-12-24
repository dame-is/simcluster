/**
 * A channel of Colibri's (https://colibri.social), put together from what was
 * read from its space (./space.svelte.ts): its messages in order, each with
 * its reactions and what it replies to; and the records for writing one
 * here. Pure, so it can be tested.
 *
 * The records are Colibri's (`social.colibri.beta.*`), in each person's own
 * repo inside the channel's space, so what is written here shows on Colibri
 * and the other way round. The account the Colibri Space belongs to (the
 * community, below) writes some of its own: the channel's name, where each
 * message goes in the order, the labels its moderators put on messages, and
 * messages that a bridge passes on from another service.
 *
 * Anyone in the space can write any record, so what someone else wrote is
 * checked before it is used, and what only the community may say is read
 * from its own repo alone, as Colibri's server reads it.
 */

import { pictureType } from '#lib/atproto/pictures.ts';
import { when } from '#lib/atproto/labels.ts';
import type { Sight } from '#lib/blocks/hidden.ts';
import { obj } from '#lib/data/json.ts';
import { cleanText } from '#lib/data/text.ts';
import type { Author, LinePicture, Veil } from '#lib/data/types.ts';
import type { Mark } from '#lib/talk/channels.ts';
import { toEmoji } from '#lib/talk/reactions.ts';
import { COLLECTIONS, type ColibriChannel } from './address.ts';
import { facetsFor, facetsOf, stretches, type ColibriFacet } from './words.ts';

/** The most a message can be, in UTF-8 bytes, as its lexicon says. */
export const MESSAGE_BYTES = 2_048;
/** How many of the newest messages are shown. The rest are on Colibri. */
export const SHOWN = 150;

/** A record as the space hands it back. One that is still on its way to the member's server has no CID yet. */
export type Raw = { repo: string; collection: string; rkey: string; value: unknown; cid: string };

/** One emoji on a message: who put it on, in order, and the keys of the viewer's own records of it. */
export type Tally = { emoji: string; by: string[]; mine: string[] };

export type ColibriLine = {
	/** `repo/rkey`. */
	id: string;
	repo: string;
	rkey: string;
	by: Author;
	/** Who it is really from, when a bridge passed it on from another service. */
	from: { name: string; platform: string } | null;
	at: number;
	edited: boolean;
	text: string;
	facets: ColibriFacet[];
	/** What it passes on from another message, if it does. */
	forward: { text: string; facets: ColibriFacet[] } | null;
	/** The message it replies to, by id, whether or not it is here. */
	parent: string | null;
	/** Its pictures, and those whoever sent it hid as a spoiler. */
	pictures: LinePicture[];
	spoilers: LinePicture[];
	/** The names of any other files that came with it, which are to be had on Colibri. */
	files: string[];
	tallies: Tally[];
	mine: boolean;
	/** The member's own, on its way to their server. */
	sending: boolean;
	/** Why it stands as a stub for the viewer, if it does (src/lib/blocks). */
	veil?: Veil;
};

export type Channel = {
	/** What Colibri calls it, once that has been read. */
	name: string | null;
	/** In the order Colibri shows them, the newest last. */
	lines: ColibriLine[];
	/** Whether there are older ones than these. */
	more: boolean;
};

export type Options = {
	viewer: string;
	name: (did: string) => string;
	now: number;
	/** How much of each person the viewer sees (src/lib/blocks). Left out, everyone is seen. */
	sight?: (did: string) => Sight;
};

/* ── Reading what is written ── */

const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null);
const idOf = (did: string, rkey: string) => `${did}/${rkey}`;

const KEY = /^[A-Za-z0-9._:~-]{1,512}$/;

/** A message a record points at by its author and key (`#recordRef`), as an id. */
function refOf(v: unknown): string | null {
	const ref = obj(v);
	const [did, rkey] = [str(ref?.did, 2048), str(ref?.rkey, 512)];
	return did?.startsWith('did:') && rkey && KEY.test(rkey) ? idOf(did, rkey) : null;
}

/**
 * The message a record points at: by its address when that is one in this
 * channel, or else by author and key, which is the order Colibri reads them in.
 */
function pointsAt(space: string, uri: unknown, ref: unknown): string | null {
	const at = str(uri, 4096);
	if (at?.startsWith(`${space}/`)) {
		const [did, collection, rkey, ...rest] = at.slice(space.length + 1).split('/');
		if (!rest.length && collection === COLLECTIONS.message) {
			const id = refOf({ did, rkey });
			if (id) return id;
		}
	}
	return refOf(ref);
}

/** A blob's CID, as the space hands it back (`ref` a CID) or as JSON (`{ $link }`). */
function cidOf(v: unknown): string | null {
	const ref = obj(obj(v)?.ref);
	if (!ref) return null;
	const text = typeof ref.$link === 'string' ? ref.$link : String(ref);
	return /^b[a-z2-7]{8,}$/.test(text) ? text : null;
}

/** A side of a picture, or a stand-in where the record gives none that makes sense. */
const side = (v: unknown, other: number) =>
	Number.isInteger(v) && Number(v) > 0 && Number(v) <= 100_000 ? Number(v) : other;

type Attached = Pick<ColibriLine, 'pictures' | 'spoilers' | 'files'>;

function attachedTo(repo: string, v: unknown): Attached {
	const out: Attached = { pictures: [], spoilers: [], files: [] };
	if (!Array.isArray(v)) return out;
	for (const item of v.slice(0, 20)) {
		const file = obj(item);
		const cid = cidOf(file?.blob);
		if (!file || !cid) continue;
		const mime = pictureType(str(obj(file.blob)?.mimeType, 128) ?? '');
		if (!mime) {
			out.files.push(str(file.name, 256)?.trim() || 'A file');
			continue;
		}
		(file.spoiler === true ? out.spoilers : out.pictures).push({
			repo,
			blob: cid,
			mime,
			alt: str(file.alt, 20_000) ?? '',
			width: side(file.width, 4),
			height: side(file.height, 3)
		});
	}
	return out;
}

/** A custom emoji's shortcode, which is shown as its name: this site can't draw the emoji. */
const SHORTCODE = /^:?[\w.+-]{2,62}:?$/;

const emojiOf = (v: unknown): string | null => {
	const raw = str(v, 64);
	return raw && (toEmoji(raw) ?? (SHORTCODE.test(raw) ? raw : null));
};

/** Who a bridge says wrote a record. Only the community's word is taken for it. */
function bridgedBy(raw: Raw, community: string) {
	const from = raw.repo === community ? obj(obj(raw.value)?.bridged) : null;
	const [name, platform] = [str(from?.name, 1280)?.trim(), str(from?.platform, 64)?.trim()];
	return name && platform ? { name, platform, id: str(from?.remoteId, 256) ?? name } : null;
}

/* ── Putting it together ── */

export function channelFrom(
	records: Iterable<Raw>,
	{ space, community }: Pick<ColibriChannel, 'space' | 'community'>,
	{ viewer, name, now, sight = () => null }: Options
): Channel {
	const messages: Raw[] = [];
	const reactions: Raw[] = [];
	const labels: Raw[] = [];
	const places = new Map<string, string>();
	let title: string | null = null;
	for (const raw of records) {
		const value = obj(raw.value);
		if (!value || value.$type !== raw.collection) continue;
		if (raw.collection === COLLECTIONS.message) messages.push(raw);
		else if (raw.collection === COLLECTIONS.reaction) reactions.push(raw);
		if (raw.repo !== community) continue;
		if (raw.collection === COLLECTIONS.label) labels.push(raw);
		else if (raw.collection === COLLECTIONS.channel && raw.rkey === 'self') {
			title = str(value.name, 320)?.trim() || null;
		} else if (raw.collection === COLLECTIONS.placement) {
			// Where there are two for a message, the earlier stands.
			const id = refOf(value.subject);
			const before = id && places.get(id);
			if (id && (!before || raw.rkey < before)) places.set(id, raw.rkey);
		}
	}

	// The last label of a kind on a message says whether it stands: it may be there to take back
	// one before it. A message moved to another channel shows there and not here.
	const out = new Map<string, boolean>();
	for (const raw of labels.sort((a, b) => (a.rkey < b.rkey ? -1 : 1))) {
		const value = obj(raw.value)!;
		if (value.val !== 'hidden' && value.val !== 'moved') continue;
		if (obj(value.subject)?.collection !== COLLECTIONS.message) continue;
		const id = refOf(value.subject);
		if (id) out.set(`${value.val} ${id}`, value.neg !== true);
	}

	const tallies = new Map<string, Map<string, Tally>>();
	for (const raw of reactions.sort((a, b) => (a.rkey < b.rkey ? -1 : 1))) {
		const value = obj(raw.value)!;
		const [id, emoji] = [pointsAt(space, value.uri, value.target), emojiOf(value.emoji)];
		if (!id || !emoji) continue;
		// Nobody to name here for a reaction from another service, but it counts.
		const bridged = bridgedBy(raw, community);
		const who = bridged ? `${bridged.platform}:${bridged.id}` : raw.repo;
		let on = tallies.get(id);
		if (!on) tallies.set(id, (on = new Map()));
		let tally = on.get(emoji);
		if (!tally) on.set(emoji, (tally = { emoji, by: [], mine: [] }));
		if (!tally.by.includes(who)) tally.by.push(who);
		if (raw.repo === viewer && !bridged) tally.mine.push(raw.rkey);
	}

	const lines: ColibriLine[] = [];
	for (const raw of messages) {
		const id = idOf(raw.repo, raw.rkey);
		if (out.get(`hidden ${id}`) || out.get(`moved ${id}`)) continue;
		const value = obj(raw.value)!;
		const text = str(value.text, MESSAGE_BYTES);
		const createdAt = str(value.createdAt, 64);
		if (text === null || createdAt === null) continue;
		const passed = obj(value.forward);
		const passedText = str(passed?.text, MESSAGE_BYTES);
		const forward =
			passedText === null
				? null
				: { text: passedText, facets: facetsOf(passed?.facets, passedText) };
		const own = attachedTo(raw.repo, value.attachments);
		const theirs = attachedTo(raw.repo, passed?.attachments);
		const attached: Attached = {
			pictures: [...own.pictures, ...theirs.pictures],
			spoilers: [...own.spoilers, ...theirs.spoilers],
			files: [...own.files, ...theirs.files]
		};
		if (!text.trim() && !forward && !Object.values(attached).some((list) => list.length)) continue;
		const seen = sight(raw.repo);
		if (seen === 'wait') continue;
		const bridged = bridgedBy(raw, community);
		const parent = pointsAt(space, value.parentUri, value.parent);
		const line: ColibriLine = {
			id,
			repo: raw.repo,
			rkey: raw.rkey,
			by: { id: raw.repo, name: bridged?.name ?? name(raw.repo) },
			from: bridged && { name: bridged.name, platform: bridged.platform },
			at: when(createdAt, now),
			edited: typeof value.updatedAt === 'string',
			text,
			facets: facetsOf(value.facets, text),
			forward,
			parent: parent === id ? null : parent,
			...attached,
			tallies: [...(tallies.get(id)?.values() ?? [])],
			mine: raw.repo === viewer,
			sending: !raw.cid
		};
		if (seen === 'mute') line.veil = 'mute';
		else if (seen === 'block') {
			Object.assign(line, {
				by: { id: raw.repo, name: '' },
				text: '',
				facets: [],
				forward: null,
				pictures: [],
				spoilers: [],
				files: [],
				tallies: [],
				veil: 'block'
			} satisfies Partial<ColibriLine>);
		}
		lines.push(line);
	}
	return { name: title, lines: inOrder(lines, places).slice(-SHOWN), more: lines.length > SHOWN };
}

/**
 * Messages in Colibri's order, oldest first: each at the place the community
 * gave it, or else at its own key, which is when it was written, or just
 * under what it replies to where that would put it above.
 */
export function inOrder<T extends Pick<ColibriLine, 'id' | 'rkey' | 'parent'>>(
	lines: readonly T[],
	places: ReadonlyMap<string, string>
): T[] {
	const byId = new Map(lines.map((line) => [line.id, line]));
	/** A place: a key, and how many replies down from the message at that key. */
	type Place = { key: string; down: number };
	const found = new Map<string, Place>();
	for (const [id, key] of places) found.set(id, { key, down: 0 });
	const placeOf = (line: T): Place => {
		// Up through what it replies to, as far as one whose place is known, then back down. Replies
		// can only go round in a circle where someone wrote them by hand to, and it ends there too.
		const chain = new Map<string, T>();
		let up: T | undefined = line;
		while (up && !found.has(up.id) && !chain.has(up.id)) {
			chain.set(up.id, up);
			up = up.parent ? byId.get(up.parent) : undefined;
		}
		for (const one of [...chain.values()].reverse()) {
			const over = one.parent && byId.has(one.parent) ? found.get(one.parent) : undefined;
			const under = over && over.key >= one.rkey;
			found.set(
				one.id,
				under ? { key: over.key, down: over.down + 1 } : { key: one.rkey, down: 0 }
			);
		}
		return found.get(line.id)!;
	};
	const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
	return lines
		.map((line) => ({ line, place: placeOf(line) }))
		.sort(
			(a, b) =>
				order(a.place.key, b.place.key) ||
				a.place.down - b.place.down ||
				order(a.line.rkey, b.line.rkey) ||
				order(a.line.id, b.line.id)
		)
		.map(({ line }) => line);
}

/** What a row of the log is: a message, under its writer's name or not (`lead`), or a stub for some that are hidden. */
export type Row = Mark &
	(
		| { kind: 'said'; line: ColibriLine; lead: boolean }
		| { kind: 'veil'; veil: Veil; ids: string[]; by: Set<string> }
	);

/** Messages from one person this close together run on under one name. */
const GAP = 5 * 60_000;

/**
 * The log's rows, run together as the site's own channels are
 * (src/lib/talk/Channel.svelte): one person's messages close together stand
 * under one name, except a reply, which starts afresh; and those of anyone
 * hidden from the member (`veilOf`) are one stub.
 */
export function rowsOf(
	lines: readonly ColibriLine[],
	veilOf: (line: ColibriLine) => Veil | null
): Row[] {
	const out: Row[] = [];
	let before: ColibriLine | null = null;
	for (const line of lines) {
		const { id, at } = line;
		const veil = veilOf(line);
		const last = out.at(-1);
		if (!veil) {
			const lead =
				!before ||
				!!line.parent ||
				before.repo !== line.repo ||
				before.by.name !== line.by.name ||
				at - before.at > GAP;
			out.push({ kind: 'said', key: id, at, id, line, lead });
		} else if (last?.kind === 'veil' && last.veil === veil) {
			last.ids.push(id);
			last.by.add(line.repo);
		} else {
			const by = new Set([line.repo]);
			out.push({ kind: 'veil', key: `veil ${id}`, at, id, veil, ids: [id], by });
		}
		before = veil ? null : line;
	}
	return out;
}

/** Words on one line, with what was hidden as a spoiler still hidden. */
const plain = (text: string, facets: readonly ColibriFacet[]) =>
	stretches(text, facets)
		.map(({ spoiler, pieces }) => (spoiler ? '(spoiler)' : pieces.map((p) => p.text).join('')))
		.join('');

/** How a message starts, for the reply under it: what it says, passes on or came with. */
export function gistOf(line: ColibriLine): string {
	const { text, facets, forward, pictures, spoilers, files } = line;
	if (text.trim()) return plain(text, facets);
	if (forward?.text.trim()) return plain(forward.text, forward.facets);
	const n = pictures.length + spoilers.length;
	if (n) return n === 1 ? 'A picture' : `${n} pictures`;
	return files[0] ?? '';
}

/* ── Writing ── */

/** What a record points at a message with: Colibri writes both, and reads either. */
function pointTo(space: string, id: string) {
	const at = id.lastIndexOf('/');
	const [did, rkey] = [id.slice(0, at), id.slice(at + 1)];
	return { ref: { did, rkey }, uri: `${space}/${did}/${COLLECTIONS.message}/${rkey}` };
}

export function messageRecord(input: {
	space: string;
	text: string;
	/** Handles, in lower case, to DIDs: who can be mentioned. */
	members: ReadonlyMap<string, string>;
	/** The message it replies to, by id. */
	parent?: string | null;
	now?: number;
}): Record<string, unknown> {
	const text = cleanText(input.text, Infinity);
	const facets = facetsFor(text, input.members);
	const to = input.parent ? pointTo(input.space, input.parent) : null;
	return {
		$type: COLLECTIONS.message,
		text,
		createdAt: new Date(input.now ?? Date.now()).toISOString(),
		...(facets.length ? { facets } : {}),
		...(to ? { parent: to.ref, parentUri: to.uri } : {})
	};
}

export function reactionRecord(space: string, id: string, emoji: string): Record<string, unknown> {
	const to = pointTo(space, id);
	return { $type: COLLECTIONS.reaction, emoji, target: to.ref, uri: to.uri };
}
