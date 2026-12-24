/**
 * Music the cluster makes, from plyr.fm, where people upload their own
 * tracks into their own accounts as `fm.plyr.track` records.
 *
 * A track's audio is at plyr.fm (`audioUrl`), in the person's own account
 * (`audioBlob`), or both, and then `audioUrl` comes first: a blob's host may
 * send the browser to a signed address that runs out after a minute, and
 * skipping ahead later in the track would then fail.
 *
 * Pure, so it can be tested without a browser.
 */

import { isObject } from '#lib/data/json.ts';
import { plyrTrackLink } from './links.ts';

export { clockTime } from './time.ts';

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
	seconds: number | null;
	audio: string;
	image: string | null;
	/** The account labels it as adult: its picture is covered until asked for. */
	adult: boolean;
	tags: string[];
	/** When it was put up, in milliseconds. */
	at: number;
	link: string;
	/**
	 * Whether it was made on this site and not read from plyr.fm: a tape from
	 * the music board in the Create room (src/lib/create/studio.svelte.ts), whose
	 * link is that room.
	 */
	here?: boolean;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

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
 * or kept for supporters or a private space, since nobody signs in to
 * plyr.fm here.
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

/** The address of the track a plyr.fm like is for. */
export function likedTrack(value: unknown): string | null {
	if (!isObject(value) || !isObject(value.subject)) return null;
	const uri = value.subject.uri;
	return typeof uri === 'string' && uri.startsWith('at://') && uri.includes(`/${PLYR_TRACK}/`)
		? uri
		: null;
}
