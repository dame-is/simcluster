/**
 * A tape in a link: `/create/music?tape=…`. The whole tape is in the address, made
 * small (short names, whole numbers, then squeezed), so it can be sent
 * anywhere a link can go and nothing is kept on a server. Opening one shows
 * the tape on the music board in the Create room, to play or to keep a copy of.
 *
 * A link carries the music and nothing about who made it: anyone can write a
 * link by hand, so a name in one would prove nothing. A voice's take is left
 * behind, since sound is far too big for an address.
 *
 * What is read from a link is untrusted. It is held to a size before and
 * after it is opened out, and then goes through `tapeFrom` (./tape.ts) like a
 * tape from anywhere else. The first letter of the packed text says how it
 * was packed (`z` squeezed, `j` not), and those two stay readable for good.
 *
 * Pure but for the browser's own squeezing, which Node has too, so it can be
 * tested without a browser.
 */

import {
	KIND_IDS,
	KIT_IDS,
	SCALE_IDS,
	tapeFrom,
	THEREMIN_TONES,
	WAVES,
	type Note,
	type Patch,
	type Point,
	type Tape,
	type Track
} from './tape.ts';

/** The longest packed tape that is read, in characters, and the most it may open out to, in bytes. */
export const MOST_PACKED = 16_000;
const MOST_OPENED = 160_000;

const PATCH_PARTS = [
	'thick',
	'bell',
	'sub',
	'cutoff',
	'bite',
	'attack',
	'release',
	'hold',
	'wobble'
] as const;

/** A track with short names and whole numbers: times in quarter steps, shares in hundredths. */
type Lean = {
	k: number;
	n: string;
	i: number;
	/** Level, pan, reverb, echo, and 1 if it is muted. */
	m: number[];
	/** Notes, four numbers each. */
	o?: number[];
	/** A kit, by its place in the list. */
	d?: number;
	/** A patch: the wave, the nine knobs, then the octave. */
	p?: number[];
	/** A theremin's sweeps, three numbers a point, and how it is set: snap, range, tone, vibrato. */
	g?: number[][];
	t?: number[];
};

type LeanTape = {
	n: string;
	/** Tempo, swing, key, scale and bars. */
	s: number[];
	f?: string;
	t: Lean[];
};

function lean(track: Track): Lean {
	const out: Lean = {
		k: KIND_IDS.indexOf(track.kind),
		n: track.name,
		i: track.ink,
		m: [track.level, track.pan, track.verb, track.echo, track.mute ? 1 : 0]
	};
	if (track.notes.length) {
		out.o = track.notes.flatMap(([at, pitch, length, loud]) => [
			Math.round(at * 4),
			pitch,
			Math.round(length * 4),
			Math.round(loud * 100)
		]);
	}
	if (track.kit) out.d = KIT_IDS.indexOf(track.kit);
	if (track.patch) {
		const patch = track.patch;
		out.p = [
			WAVES.findIndex((w) => w.id === patch.wave),
			...PATCH_PARTS.map((part) => Math.round(patch[part] * 100)),
			patch.oct
		];
	}
	if (track.kind === 'theremin') {
		out.g = (track.sweeps ?? []).map((sweep) =>
			sweep.flatMap(([at, across, up]) => [
				Math.round(at * 4),
				Math.round(across * 100),
				Math.round(up * 100)
			])
		);
		out.t = [
			track.snap === false ? 0 : 1,
			track.range ?? 1,
			THEREMIN_TONES.findIndex((t) => t.id === track.tone),
			track.vib ?? 35
		];
	}
	return out;
}

const numbers = (value: unknown): number[] =>
	Array.isArray(value) ? value.filter((n): n is number => typeof n === 'number') : [];

/** A lean track opened out into the fields a tape has. `tapeFrom` checks every one of them after. */
function full(value: unknown, id: string): Record<string, unknown> | null {
	if (typeof value !== 'object' || value === null) return null;
	const track = value as Record<string, unknown>;
	const [level, pan, verb, echo, mute] = numbers(track.m);
	const flat = numbers(track.o);
	const notes: Note[] = [];
	for (let i = 0; i + 3 < flat.length; i += 4) {
		notes.push([flat[i] / 4, flat[i + 1], flat[i + 2] / 4, flat[i + 3] / 100]);
	}
	const out: Record<string, unknown> = {
		id,
		kind: KIND_IDS[track.k as number],
		name: track.n,
		ink: track.i,
		level,
		pan,
		verb,
		echo,
		mute: mute === 1,
		notes
	};
	if (typeof track.d === 'number') out.kit = KIT_IDS[track.d];
	const knobs = numbers(track.p);
	if (knobs.length === PATCH_PARTS.length + 2) {
		const patch: Partial<Record<keyof Patch, unknown>> = { wave: WAVES[knobs[0]]?.id };
		PATCH_PARTS.forEach((part, i) => (patch[part] = knobs[i + 1] / 100));
		patch.oct = knobs[PATCH_PARTS.length + 1];
		out.patch = patch;
	}
	if (Array.isArray(track.g)) {
		out.sweeps = track.g.map((sweep) => {
			const run = numbers(sweep);
			const points: Point[] = [];
			for (let i = 0; i + 2 < run.length; i += 3) {
				points.push([run[i] / 4, run[i + 1] / 100, run[i + 2] / 100]);
			}
			return points;
		});
	}
	const [snap, range, tone, vib] = numbers(track.t);
	if (Array.isArray(track.t)) {
		out.snap = snap !== 0;
		out.range = range;
		out.tone = THEREMIN_TONES[tone]?.id;
		out.vib = vib;
	}
	return out;
}

/* ── To and from the letters an address can hold ── */

function lettersOf(bytes: Uint8Array): string {
	let text = '';
	for (const byte of bytes) text += String.fromCharCode(byte);
	return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function bytesOf(letters: string): Uint8Array | null {
	try {
		const text = atob(letters.replaceAll('-', '+').replaceAll('_', '/'));
		return Uint8Array.from(text, (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
}

/** Bytes squeezed by the browser, or null where it has no way to. */
async function squeezed(bytes: Uint8Array): Promise<Uint8Array | null> {
	if (typeof CompressionStream === 'undefined') return null;
	try {
		const stream = new Blob([bytes as BlobPart])
			.stream()
			.pipeThrough(new CompressionStream('deflate-raw'));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	} catch {
		return null;
	}
}

/** Squeezed bytes opened out, or null if they are not what they say or open out to too much. */
async function opened(bytes: Uint8Array): Promise<Uint8Array | null> {
	if (typeof DecompressionStream === 'undefined') return null;
	try {
		const reader = new Blob([bytes as BlobPart])
			.stream()
			.pipeThrough(new DecompressionStream('deflate-raw'))
			.getReader();
		const parts: Uint8Array[] = [];
		let size = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.length;
			// Something small that opens out without end is stopped here.
			if (size > MOST_OPENED) {
				await reader.cancel();
				return null;
			}
			parts.push(value);
		}
		const whole = new Uint8Array(size);
		let at = 0;
		for (const part of parts) {
			whole.set(part, at);
			at += part.length;
		}
		return whole;
	} catch {
		return null;
	}
}

/* ── The link ── */

/** A tape as the text that goes in a link. Its voice tracks are left out. */
export async function packed(tape: Tape): Promise<string> {
	const small: LeanTape = {
		n: tape.name,
		s: [tape.bpm, tape.swing, tape.key, SCALE_IDS.indexOf(tape.scale), tape.bars],
		t: tape.tracks.filter((track) => track.kind !== 'voice').map(lean)
	};
	if (tape.from) small.f = tape.from;
	const bytes = new TextEncoder().encode(JSON.stringify(small));
	const tight = await squeezed(bytes);
	return tight && tight.length < bytes.length ? `z${lettersOf(tight)}` : `j${lettersOf(bytes)}`;
}

/**
 * The tape in some packed text, or null if there is none to be read. It
 * comes back with new ids from `id`, as a tape of the browser that opened it.
 */
export async function unpacked(text: string, now: number, id: () => string): Promise<Tape | null> {
	if (text.length < 2 || text.length > MOST_PACKED || !/^[zj][\w-]+$/.test(text)) return null;
	const raw = bytesOf(text.slice(1));
	if (!raw) return null;
	const bytes = text[0] === 'z' ? await opened(raw) : raw;
	if (!bytes || bytes.length > MOST_OPENED) return null;
	let value: unknown;
	try {
		value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
	} catch {
		return null;
	}
	if (typeof value !== 'object' || value === null) return null;
	const small = value as Record<string, unknown>;
	if (!Array.isArray(small.t)) return null;
	const [bpm, swing, key, scale, bars] = numbers(small.s);
	return tapeFrom(
		{
			id: id(),
			name: small.n,
			bpm,
			swing,
			key,
			scale: SCALE_IDS[scale],
			bars,
			from: small.f,
			made: now,
			changed: now,
			tracks: small.t.map((track) => full(track, id())).filter((track) => track !== null)
		},
		now
	);
}

/** The address of a tape on this site, from its packed text. */
export const tapeHref = (text: string) => `/create/music?tape=${text}`;

/** The packed tape in an address's query, if it has one. */
export function tapeIn(search: string): string | null {
	const text = new URLSearchParams(search).get('tape');
	return text && text.length <= MOST_PACKED && /^[zj][\w-]+$/.test(text) ? text : null;
}
