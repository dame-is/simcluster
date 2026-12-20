/**
 * Music the cluster makes, from plyr.fm (plyr.fm), where people upload their
 * own tracks into their own accounts as `fm.plyr.track` records. In
 * December 2026, 23 of the Directory's accounts had put 177 tracks there.
 *
 * A track's audio is in one of two places: plyr.fm's own store, at the
 * address in `audioUrl`, or a blob in the person's own account
 * (`audioBlob`). Both can be played in the browser and both let a player
 * skip ahead. `audioUrl` comes first where a record has both: a blob is
 * served by the person's host, which may send the browser to a signed
 * address that runs out after a minute, and skipping ahead later in the
 * track would then fail.
 *
 * Some tracks are kept for supporters or for people signed in at plyr.fm,
 * or kept in a private space. Nobody signs in to plyr.fm here, so those
 * are left out.
 *
 * Pure, so it can be tested without a browser.
 */

import { plyrTrackLink } from './links.ts';

export const PLYR_TRACK = 'fm.plyr.track';
export const PLYR_LIKE = 'fm.plyr.like';

export type PlyrTrack = {
	uri: string;
	did: string;
	rkey: string;
	title: string;
	artist: string;
	album: string | null;
	description: string | null;
	/** Length in seconds, when the record says. */
	seconds: number | null;
	/** Where the audio is. */
	audio: string;
	/** A picture for it, if it has one. */
	image: string | null;
	/** The account labels it as adult: its picture is covered until asked for. */
	adult: boolean;
	tags: string[];
	/** When it was put up, in milliseconds. */
	at: number;
	/** Its page on plyr.fm. */
	link: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const isObject = (value: unknown): value is Json => !!value && typeof value === 'object';

const text = (value: unknown, max = 300): string | null => {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	return trimmed ? trimmed.slice(0, max) : null;
};

const https = (value: unknown): string | null => {
	const raw = text(value, 2048);
	if (!raw) return null;
	try {
		const url = new URL(raw);
		return url.protocol === 'https:' ? url.href : null;
	} catch {
		return null;
	}
};

/** A blob's address on the host that keeps it. */
export const blobUrl = (pds: string, did: string, cid: string) =>
	`${pds.replace(/\/$/, '')}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`;

const cidOf = (blob: unknown): string | null => {
	if (!isObject(blob)) return null;
	const ref = blob.ref;
	if (isObject(ref) && typeof ref.$link === 'string') return ref.$link;
	if (typeof blob.cid === 'string') return blob.cid;
	return null;
};

/** The labels plyr.fm lets an uploader put on their track that mean it is for adults. */
const ADULT = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);

/**
 * A track from its record, or null when it can't be played here: no audio,
 * or kept for supporters, people signed in, or a private space.
 */
export function readTrack(uri: string, value: unknown, pds: string): PlyrTrack | null {
	if (!isObject(value)) return null;
	const m = /^at:\/\/([^/]+)\/[^/]+\/([^/]+)$/.exec(uri);
	if (!m) return null;
	const [, did, rkey] = m;
	const title = text(value.title);
	if (!title) return null;
	if (value.supportGate || value.audioSpace) return null;
	const blob = cidOf(value.audioBlob);
	const audio = https(value.audioUrl) ?? (blob ? blobUrl(pds, did, blob) : null);
	if (!audio) return null;
	const imageBlob = cidOf(value.imageBlob);
	const labels =
		isObject(value.labels) && Array.isArray(value.labels.values)
			? value.labels.values.map((l: unknown) => (isObject(l) ? String(l.val ?? '') : ''))
			: [];
	const at = Date.parse(String(value.createdAt ?? ''));
	return {
		uri,
		did,
		rkey,
		title,
		artist: text(value.artist) ?? '',
		album: text(value.album),
		description: text(value.description, 600),
		seconds:
			typeof value.duration === 'number' && value.duration > 0 ? Math.round(value.duration) : null,
		audio,
		image: https(value.imageUrl) ?? (imageBlob ? blobUrl(pds, did, imageBlob) : null),
		adult: labels.some((l: string) => ADULT.has(l)),
		tags: Array.isArray(value.tags)
			? value.tags
					.map((t: unknown) => text(t, 40))
					.filter((t: string | null): t is string => !!t)
					.slice(0, 6)
			: [],
		at: Number.isFinite(at) ? at : 0,
		link: plyrTrackLink(did, rkey)
	};
}

/** The track a plyr.fm like is for, from its record. */
export function likedTrack(value: unknown): string | null {
	if (!isObject(value) || !isObject(value.subject)) return null;
	const uri = value.subject.uri;
	return typeof uri === 'string' && uri.startsWith('at://') && uri.includes(`/${PLYR_TRACK}/`)
		? uri
		: null;
}

/** "3:07", or "1:02:09" for an hour or more. */
export function clockTime(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = String(s % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
