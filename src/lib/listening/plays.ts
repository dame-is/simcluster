/**
 * What the cluster listens to, worked out from the records people's
 * scrobblers write into their own accounts: teal.fm's plays and Rocksky's
 * scrobbles, and the "now playing" record each of them keeps.
 *
 * Two things make the records harder to count than they look:
 *
 *   - Rocksky writes a teal.fm play for every scrobble it writes, so most
 *     listens arrive twice, once in each collection. In a week of December
 *     2026, 1,056 of the cluster's 1,057 Rocksky scrobbles had a teal.fm play
 *     for the same track within three minutes. They are counted once here,
 *     with what each record knows put together (Rocksky has the cover and a
 *     Spotify link; teal.fm usually has the ISRC and where it was played).
 *   - People import years of history. An import writes thousands of plays
 *     today that were played in 2016. A play counts by when it was played
 *     (`playedTime`), never by when it was written.
 *
 * Pure: no requests, no Svelte, so it can be tested without a browser.
 */

import { isObject } from '#lib/data/json.ts';

export const TEAL_PLAY = 'fm.teal.feed.play';
export const ROCKSKY_SCROBBLE = 'app.rocksky.scrobble';
export const TEAL_STATUS = 'fm.teal.actor.status';
export const ROCKSKY_STATUS = 'app.rocksky.actor.status';

/**
 * The plays the room reads. teal.fm's earlier collection,
 * fm.teal.alpha.feed.play, is left out: none of the cluster's accounts had
 * written to it in the 30 days to 20 December 2026, and every one of them
 * that listens writes fm.teal.feed.play now.
 */
export const PLAY_COLLECTIONS = [TEAL_PLAY, ROCKSKY_SCROBBLE] as const;
export const STATUS_COLLECTIONS = [TEAL_STATUS, ROCKSKY_STATUS] as const;

export type Source = 'teal' | 'rocksky';

export type Play = {
	/** The record's address. A listen merged from two records keeps the first one's. */
	uri: string;
	did: string;
	source: Source;
	/** When playback began, in milliseconds. */
	at: number;
	track: string;
	/** The artists in the order the record gives them; the first is the one the charts credit. */
	artists: string[];
	album: string | null;
	/** The album's artist, where the record says, for telling albums of the same name apart. */
	albumArtist: string | null;
	/** How long the track is, in seconds, when the record says. */
	seconds: number | null;
	isrc: string | null;
	/** MusicBrainz IDs, bare (without teal.fm's `mbid:`). */
	recording: string | null;
	release: string | null;
	/** Where it was played: a link to the track on the service, when the scrobbler gave one. */
	origin: string | null;
	/** The service it was played on, as a host ("open.spotify.com"), when known. */
	service: string | null;
	/** The app that wrote the record ("piper", "multi-scrobbler"). */
	client: string | null;
	/** A picture of the cover, when the record carries one (Rocksky's do). */
	art: string | null;
	spotify: string | null;
	apple: string | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const text = (value: unknown, max = 512): string | null => {
	if (typeof value !== 'string') return null;
	const trimmed = value.replace(/\s+/g, ' ').trim();
	return trimmed ? trimmed.slice(0, max) : null;
};

/** A web address, if the value is one that can be linked to. */
const webUrl = (value: unknown): string | null => {
	const raw = text(value, 2048);
	if (!raw) return null;
	try {
		const url = new URL(raw);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
};

const hostOf = (value: string | null): string | null => {
	if (!value) return null;
	try {
		return new URL(value.includes('://') ? value : `https://${value}`).hostname.replace(
			/^www\./,
			''
		);
	} catch {
		return null;
	}
};

/** A MusicBrainz ID, bare: teal.fm writes them as `mbid:<uuid>`. */
export const bareMbid = (value: unknown): string | null => {
	const raw = text(value, 64)
		?.replace(/^mbid:/i, '')
		.toLowerCase();
	return raw && /^[0-9a-f-]{36}$/.test(raw) ? raw : null;
};

const isrcOf = (value: unknown): string | null => {
	const raw = text(value, 32)?.replace(/[-\s]/g, '').toUpperCase();
	return raw && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(raw) ? raw : null;
};

const S32 = '234567abcdefghijklmnopqrstuvwxyz';

/**
 * When a record key that is a TID was made, in milliseconds, or null for a
 * key that is not one. A TID is the time it was made in microseconds, so
 * the keys of a collection sort by when their records were written.
 */
export function tidTime(rkey: string): number | null {
	if (!/^[234567a-j][234567a-z]{12}$/.test(rkey)) return null;
	let n = 0n;
	for (const ch of rkey) n = n * 32n + BigInt(S32.indexOf(ch));
	return Number((n >> 10n) / 1000n);
}

const rkeyOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

const timeOf = (value: unknown): number | null => {
	if (typeof value !== 'string') return null;
	const at = Date.parse(value);
	return Number.isFinite(at) ? at : null;
};

/** The names in a teal.fm `artists` list (or its older `artistNames`). */
function tealArtists(value: Json): string[] {
	if (Array.isArray(value.artists)) {
		const names = value.artists
			.map((artist: unknown) => (isObject(artist) ? text(artist.artistName, 256) : null))
			.filter((name: string | null): name is string => !!name);
		if (names.length) return names;
	}
	if (Array.isArray(value.artistNames))
		return value.artistNames
			.map((name: unknown) => text(name, 256))
			.filter((name: string | null): name is string => !!name);
	return [];
}

/** The service a teal.fm play was made on, as a host. */
function tealService(value: Json): string | null {
	return hostOf(text(value.musicServiceUri, 512) ?? text(value.musicServiceBaseDomain, 256));
}

const clientOf = (value: unknown): string | null => text(value, 256)?.split('/')[0] || null;

function readTeal(uri: string, did: string, value: Json): Play | null {
	const track = text(value.trackName);
	if (!track) return null;
	const at = timeOf(value.playedTime) ?? tidTime(rkeyOf(uri));
	if (at === null) return null;
	const origin = webUrl(value.originUri) ?? webUrl(value.originUrl);
	const duration = typeof value.duration === 'number' && value.duration > 0 ? value.duration : null;
	return {
		uri,
		did,
		source: 'teal',
		at,
		track,
		artists: tealArtists(value),
		album: text(value.releaseName),
		albumArtist: null,
		seconds: duration ? Math.round(duration) : null,
		isrc: isrcOf(value.isrc),
		recording: bareMbid(value.recordingMbId) ?? bareMbid(value.trackMbId),
		release: bareMbid(value.releaseMbId),
		origin,
		service: tealService(value) ?? hostOf(origin),
		client: clientOf(value.submissionClientAgent),
		art: null,
		spotify: spotifyTrack(origin),
		apple: appleTrack(origin)
	};
}

function readRocksky(uri: string, did: string, value: Json): Play | null {
	const track = text(value.title);
	if (!track) return null;
	const at = timeOf(value.createdAt) ?? tidTime(rkeyOf(uri));
	if (at === null) return null;
	const listed = Array.isArray(value.artists)
		? value.artists
				.map((artist: unknown) => (isObject(artist) ? text(artist.name, 256) : null))
				.filter((name: string | null): name is string => !!name)
		: [];
	const artist = text(value.artist, 256);
	const ms = typeof value.duration === 'number' && value.duration > 0 ? value.duration : null;
	return {
		uri,
		did,
		source: 'rocksky',
		at,
		track,
		artists: listed.length ? listed : artist ? [artist] : [],
		album: text(value.album),
		albumArtist: text(value.albumArtist, 256),
		seconds: ms ? Math.round(ms / 1000) : null,
		isrc: isrcOf(value.isrc),
		recording: bareMbid(value.mbid),
		release: null,
		origin: null,
		service: null,
		client: 'rocksky',
		art: webUrl(value.albumArtUrl),
		spotify: spotifyTrack(webUrl(value.spotifyLink)),
		apple: appleTrack(webUrl(value.appleMusicLink))
	};
}

/** A play from a record in one of PLAY_COLLECTIONS, or null if it isn't the shape its collection says. */
export function readPlay(
	collection: string,
	uri: string,
	did: string,
	value: unknown
): Play | null {
	if (!isObject(value)) return null;
	if (collection === TEAL_PLAY) return readTeal(uri, did, value);
	if (collection === ROCKSKY_SCROBBLE) return readRocksky(uri, did, value);
	return null;
}

/** A link to a track on Spotify, if this is one (an album or a search is not). */
function spotifyTrack(url: string | null): string | null {
	if (!url) return null;
	const m = /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{10,32})/.exec(
		url
	);
	return m ? `https://open.spotify.com/track/${m[1]}` : null;
}

/** A link to a track on Apple Music, if this is one: an album page with the track picked (`?i=`), or a song page. */
function appleTrack(url: string | null): string | null {
	if (!url) return null;
	try {
		const u = new URL(url);
		if (u.hostname !== 'music.apple.com') return null;
		if (/\/song\//.test(u.pathname) || (/\/album\//.test(u.pathname) && u.searchParams.has('i')))
			return u.href;
		return null;
	} catch {
		return null;
	}
}

// ─── Telling listens apart ───

/**
 * A name folded for comparing: case, accents, punctuation and spacing
 * ignored, letters of every script kept.
 */
export function fold(value: string): string {
	return value
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

/**
 * What is said about a version rather than the song: "(Remastered 2011)",
 * " - Radio Edit", "(feat. X)". A live recording or a remix is left as its
 * own track.
 */
const VERSION =
	/\s*(?:[([](?:[^()[\]]*?\b(?:feat\.?|ft\.?|featuring|remaster(?:ed)?|deluxe|edition|version|mono|stereo|edit|bonus|anniversary|expanded)\b[^()[\]]*)[)\]]|\s-\s.*\b(?:remaster(?:ed)?|edit|version|mono|stereo)\b.*)$/i;

/** A title without what it says about the version, for grouping. */
export function baseTitle(title: string): string {
	let out = title;
	for (let i = 0; i < 3; i++) {
		const next = out.replace(VERSION, '');
		if (next === out) break;
		out = next;
	}
	return out.trim() || title;
}

const firstArtist = (play: Pick<Play, 'artists'>) => play.artists[0] ?? '';

/** Which track a listen is, for the chart: the same song from two apps groups together. */
export const trackKey = (play: Pick<Play, 'artists' | 'track'>) =>
	`${fold(firstArtist(play))}|${fold(baseTitle(play.track))}`;

/** Which artist a listen is credited to: the first one named. */
const artistKey = (play: Pick<Play, 'artists'>) => fold(firstArtist(play));

/** Which album a listen is from, or null when the record doesn't say. */
export function albumKey(play: Pick<Play, 'album' | 'albumArtist' | 'artists'>): string | null {
	if (!play.album) return null;
	const title = fold(baseTitle(play.album));
	if (!title) return null;
	return `${fold(play.albumArtist ?? firstArtist(play))}|${title}`;
}

/** How far apart two records of one listen can be dated: Rocksky and teal.fm disagree by up to a few minutes. */
const ACROSS_MS = 3 * 60_000;
/** Two records from the same kind of scrobbler, such as two apps both writing teal.fm plays. */
const WITHIN_MS = 60_000;

/** Whether two plays are one listen written twice. */
export function sameListen(a: Play, b: Play): boolean {
	if (a.did !== b.did) return false;
	if (fold(baseTitle(a.track)) !== fold(baseTitle(b.track))) return false;
	const apart = Math.abs(a.at - b.at);
	if (a.source !== b.source) return apart <= ACROSS_MS;
	// The same track played twice running is a track's length apart, so stay well under that.
	const length = (a.seconds ?? b.seconds ?? 120) * 1000;
	return apart <= Math.min(WITHIN_MS, length / 2);
}

/** One listen from two records: the first's identity, and whatever either knows. */
export function merge(a: Play, b: Play): Play {
	// teal.fm's record is the base where there is one: it says where the track was played.
	const [base, other] = a.source === 'teal' || b.source !== 'teal' ? [a, b] : [b, a];
	return {
		...base,
		artists: base.artists.length ? base.artists : other.artists,
		album: base.album ?? other.album,
		albumArtist: base.albumArtist ?? other.albumArtist,
		seconds: base.seconds ?? other.seconds,
		isrc: base.isrc ?? other.isrc,
		recording: base.recording ?? other.recording,
		release: base.release ?? other.release,
		origin: base.origin ?? other.origin,
		service: base.service ?? other.service,
		art: base.art ?? other.art,
		spotify: base.spotify ?? other.spotify,
		apple: base.apple ?? other.apple
	};
}

/**
 * The listens in a set of plays: duplicates written by two scrobblers
 * merged into one, newest first.
 */
export function listens(plays: Iterable<Play>): Play[] {
	const byDid = new Map<string, Play[]>();
	for (const play of plays) {
		const list = byDid.get(play.did);
		if (list) list.push(play);
		else byDid.set(play.did, [play]);
	}
	const out: Play[] = [];
	for (const list of byDid.values()) {
		list.sort((a, b) => a.at - b.at || (a.uri < b.uri ? -1 : 1));
		const kept: Play[] = [];
		for (const play of list) {
			// Look back over the few listens close enough in time to be the same one.
			let merged = false;
			for (let i = kept.length - 1; i >= 0 && play.at - kept[i].at <= ACROSS_MS; i--) {
				if (sameListen(kept[i], play)) {
					kept[i] = merge(kept[i], play);
					merged = true;
					break;
				}
			}
			if (!merged) kept.push(play);
		}
		out.push(...kept);
	}
	return out.sort((a, b) => b.at - a.at || (a.uri < b.uri ? -1 : 1));
}

// ─── The charts ───

export type Row = {
	key: string;
	/** What the row is called: the track's, artist's or album's name as most often written. */
	name: string;
	/** For tracks and albums, who it is by. */
	by: string | null;
	plays: number;
	/** The accounts that played it, most plays first. */
	listeners: string[];
	/** The listen that best stands for it: the one that knows most (cover, links, IDs). */
	example: Play;
};

export type Listener = { did: string; plays: number; seconds: number; top: string | null };

export type Chart = {
	plays: number;
	listeners: Listener[];
	tracks: Row[];
	artists: Row[];
	albums: Row[];
	/** How many different artists were played. */
	artistCount: number;
	/** Seconds listened, over the listens whose length is known. */
	seconds: number;
	/** How many listens that leaves out, for saying "at least". */
	unknownLength: number;
};

/** How much a listen knows, for choosing the one a row shows. */
const richness = (play: Play) =>
	(play.art ? 4 : 0) +
	(play.spotify ? 2 : 0) +
	(play.apple ? 2 : 0) +
	(play.isrc ? 1 : 0) +
	(play.release ? 1 : 0) +
	(play.album ? 1 : 0);

type Tally = {
	plays: number;
	names: Map<string, number>;
	bys: Map<string, number>;
	who: Map<string, number>;
	example: Play;
};

function tally(map: Map<string, Tally>, key: string, name: string, by: string | null, play: Play) {
	let entry = map.get(key);
	if (!entry) {
		entry = { plays: 0, names: new Map(), bys: new Map(), who: new Map(), example: play };
		map.set(key, entry);
	}
	entry.plays++;
	entry.names.set(name, (entry.names.get(name) ?? 0) + 1);
	if (by) entry.bys.set(by, (entry.bys.get(by) ?? 0) + 1);
	entry.who.set(play.did, (entry.who.get(play.did) ?? 0) + 1);
	if (richness(play) > richness(entry.example)) entry.example = play;
}

const most = (counts: Map<string, number>): string | null => {
	let best: string | null = null;
	let n = 0;
	for (const [value, c] of counts)
		if (c > n) {
			best = value;
			n = c;
		}
	return best;
};

const byCount = (counts: Map<string, number>) =>
	[...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k]) => k);

/**
 * Rows, most played first. Ties go to the one more people played, then to
 * the one played most recently, so a chart of ones and twos still means
 * something.
 */
function rows(map: Map<string, Tally>): Row[] {
	return [...map.entries()]
		.map(([key, t]) => ({
			key,
			name: most(t.names) ?? key,
			by: most(t.bys),
			plays: t.plays,
			listeners: byCount(t.who),
			example: t.example
		}))
		.sort(
			(a, b) =>
				b.plays - a.plays ||
				b.listeners.length - a.listeners.length ||
				b.example.at - a.example.at ||
				(a.key < b.key ? -1 : 1)
		);
}

/** The charts for a stretch of listens. */
export function chart(list: readonly Play[]): Chart {
	const tracks = new Map<string, Tally>();
	const artists = new Map<string, Tally>();
	const albums = new Map<string, Tally>();
	const people = new Map<
		string,
		{ plays: number; seconds: number; artists: Map<string, number> }
	>();
	let seconds = 0;
	let unknownLength = 0;

	for (const play of list) {
		const artist = firstArtist(play);
		tally(tracks, trackKey(play), baseTitle(play.track), artist || null, play);
		const ak = artistKey(play);
		if (ak) tally(artists, ak, artist, null, play);
		const album = albumKey(play);
		if (album && play.album) tally(albums, album, play.album, play.albumArtist ?? artist, play);

		if (play.seconds) seconds += play.seconds;
		else unknownLength++;

		let person = people.get(play.did);
		if (!person) {
			person = { plays: 0, seconds: 0, artists: new Map() };
			people.set(play.did, person);
		}
		person.plays++;
		person.seconds += play.seconds ?? 0;
		if (artist) person.artists.set(artist, (person.artists.get(artist) ?? 0) + 1);
	}

	const listeners = [...people.entries()]
		.map(([did, p]) => ({ did, plays: p.plays, seconds: p.seconds, top: most(p.artists) }))
		.sort((a, b) => b.plays - a.plays || (a.did < b.did ? -1 : 1));

	return {
		plays: list.length,
		listeners,
		tracks: rows(tracks),
		artists: rows(artists),
		albums: rows(albums),
		artistCount: artists.size,
		seconds,
		unknownLength
	};
}

// ─── Windows ───

export type Window = 'today' | 'week';

const DAY_MS = 24 * 60 * 60 * 1000;
/** The week the room covers: the seven days up to now. */
export const WEEK_MS = 7 * DAY_MS;

/** Midnight at the start of the day `now` is in, in the visitor's own time zone. */
export function startOfDay(now: number): number {
	const day = new Date(now);
	day.setHours(0, 0, 0, 0);
	return day.getTime();
}

/** Where a window starts. */
export const windowStart = (window: Window, now: number) =>
	window === 'today' ? startOfDay(now) : now - WEEK_MS;

/** The listens in a window, newest first, as they were given. Listens dated ahead of now are left out. */
export const within = (list: readonly Play[], window: Window, now: number) => {
	const from = windowStart(window, now);
	return list.filter((play) => play.at >= from && play.at <= now + 60_000);
};

export type Bucket = { at: number; plays: number };

/**
 * Listens counted by hour since midnight (today) or by day for the last
 * seven (the week), oldest first, for the chart of when the cluster
 * listens.
 */
export function buckets(list: readonly Play[], window: Window, now: number): Bucket[] {
	const out: Bucket[] = [];
	if (window === 'today') {
		const from = startOfDay(now);
		const hours = Math.floor((now - from) / 3_600_000) + 1;
		for (let h = 0; h < hours; h++) out.push({ at: from + h * 3_600_000, plays: 0 });
		for (const play of list) {
			const h = Math.floor((play.at - from) / 3_600_000);
			if (h >= 0 && h < out.length) out[h].plays++;
		}
		return out;
	}
	// Seven calendar days, today the last, each from its own midnight (a day can be 23 or 25 hours long).
	const days: number[] = [];
	for (let d = 6; d >= 0; d--) {
		const at = new Date(now);
		at.setDate(at.getDate() - d);
		days.push(startOfDay(at.getTime()));
	}
	for (const at of days) out.push({ at, plays: 0 });
	for (const play of list) {
		for (let i = days.length - 1; i >= 0; i--) {
			if (play.at >= days[i]) {
				out[i].plays++;
				break;
			}
		}
	}
	return out;
}

// ─── Now playing ───

export type NowPlaying = {
	did: string;
	source: Source;
	track: string;
	artists: string[];
	album: string | null;
	/** When it started, and when the record says it stops counting. */
	since: number;
	until: number;
	seconds: number | null;
	isrc: string | null;
	release: string | null;
	origin: string | null;
	service: string | null;
	art: string | null;
	spotify: string | null;
	apple: string | null;
};

/** A "now playing" record that has been left alone this long is stale, whatever it says. */
const STALE_MS = 60 * 60_000;

/**
 * What someone is playing now, from their teal.fm or Rocksky status record,
 * or null when the record says nothing is playing or has run out. teal.fm's
 * says when it expires. Rocksky's sometimes does, and otherwise runs out
 * when the track would end.
 */
export function readStatus(
	collection: string,
	did: string,
	value: unknown,
	now: number
): NowPlaying | null {
	if (!isObject(value)) return null;
	let out: NowPlaying | null = null;
	if (collection === TEAL_STATUS && isObject(value.item)) {
		const item = value.item;
		const track = text(item.trackName);
		const since = timeOf(item.playedTime) ?? timeOf(value.time);
		const until = timeOf(value.expiry);
		if (!track || since === null || until === null) return null;
		const origin = webUrl(item.originUri) ?? webUrl(item.originUrl);
		out = {
			did,
			source: 'teal',
			track,
			artists: tealArtists(item),
			album: text(item.releaseName),
			since,
			until,
			seconds: typeof item.duration === 'number' && item.duration > 0 ? item.duration : null,
			isrc: isrcOf(item.isrc),
			release: bareMbid(item.releaseMbId),
			origin,
			service: tealService(item) ?? hostOf(origin),
			art: null,
			spotify: spotifyTrack(origin),
			apple: appleTrack(origin)
		};
	} else if (collection === ROCKSKY_STATUS && isObject(value.track)) {
		const t = value.track;
		const track = text(t.name);
		const since = timeOf(value.startedAt);
		if (!track || since === null) return null;
		const ms = typeof t.durationMs === 'number' && t.durationMs > 0 ? t.durationMs : null;
		const until = timeOf(value.expiresAt) ?? (ms ? since + ms : since + 10 * 60_000);
		const artist = text(t.artist, 256);
		out = {
			did,
			source: 'rocksky',
			track,
			artists: artist ? [artist] : [],
			album: text(t.album),
			since,
			until,
			seconds: ms ? Math.round(ms / 1000) : null,
			isrc: null,
			release: null,
			origin: null,
			service: text(t.source, 64)?.toLowerCase() ?? null,
			art: webUrl(t.albumCoverUrl),
			spotify: null,
			apple: null
		};
	}
	if (!out) return null;
	// A minute's leave for a clock that is a little fast, as `within` gives.
	if (out.until <= now || out.since > now + 60_000 || now - out.since > STALE_MS) return null;
	return out;
}

/** Of two things someone is playing (teal.fm's and Rocksky's), the one that started last, with what the other knows. */
export function newer(a: NowPlaying | null, b: NowPlaying | null): NowPlaying | null {
	if (!a || !b) return a ?? b;
	const [first, second] = a.since >= b.since ? [a, b] : [b, a];
	if (fold(first.track) !== fold(second.track)) return first;
	return {
		...first,
		album: first.album ?? second.album,
		art: first.art ?? second.art,
		isrc: first.isrc ?? second.isrc,
		release: first.release ?? second.release,
		spotify: first.spotify ?? second.spotify,
		apple: first.apple ?? second.apple
	};
}

/** The service a link or host is, in words, for "on Spotify". */
export function serviceName(host: string | null): string | null {
	if (!host) return null;
	const h = host.toLowerCase();
	if (h.endsWith('spotify.com') || h === 'spotify') return 'Spotify';
	if (h === 'music.apple.com' || h === 'applemusic' || h === 'apple music') return 'Apple Music';
	if (h === 'music.youtube.com') return 'YouTube Music';
	if (h.endsWith('youtube.com') || h === 'youtu.be') return 'YouTube';
	if (h.endsWith('listenbrainz.org') || h === 'listenbrainz') return 'ListenBrainz';
	if (h.endsWith('last.fm')) return 'Last.fm';
	if (h.endsWith('tidal.com') || h === 'tidal') return 'Tidal';
	if (h.endsWith('deezer.com') || h === 'deezer') return 'Deezer';
	if (h.endsWith('bandcamp.com')) return 'Bandcamp';
	if (h.endsWith('soundcloud.com')) return 'SoundCloud';
	if (h === 'jellyfin.org' || h === 'jellyfin') return 'Jellyfin';
	if (h === 'plyr.fm') return 'plyr.fm';
	if (h === 'navidrome' || h.endsWith('navidrome.org')) return 'Navidrome';
	return host;
}
