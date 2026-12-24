/**
 * The sounds of the music board in the Create room, made in the browser from
 * nothing but oscillators and noise: a synth voice, four drum kits, six of
 * the site's own noises, a theremin, a reverb and an echo, and a channel
 * strip a track with its own meter.
 *
 * One engine is made for the speakers and another for drawing a tape into a
 * sound file (./render.ts), and both are handed the same tape and play it
 * through the same code, so the file is what was heard.
 *
 * It needs a browser's audio, so nothing here is tested by itself: what it
 * plays is decided by the plain files beside it (./tape.ts for a note's
 * pitch and time, ./clock.ts for when), which are.
 */

import {
	baseOf,
	hzOf,
	midiOf,
	PADS,
	PATCHES,
	PIECES,
	SCALES,
	stepSeconds,
	type KitId,
	type Note,
	type Patch,
	type Point,
	type Tape,
	type Track
} from './tape.ts';

/** A note that sounds until it is let go. */
export type Voice = { off(at?: number): void };

/** The theremin played by hand: it follows where the finger goes until it is lifted. */
export type Slide = { move(across: number, up: number): void; close(): void };

export type Engine = {
	/** Bring every strip to what the tape says: levels, mutes, solos, sends, and the echo's time. */
	mix(): void;
	/** One note of a track at a time. With no length it sounds until it is let go. */
	play(
		track: Track,
		pitch: number,
		time: number,
		seconds: number | null,
		loud?: number
	): Voice | undefined;
	open(track: Track, across: number, up: number): Slide;
	click(time: number, accent: boolean): void;
	/**
	 * Everything on the tape that starts in loop steps [from, to), at the times
	 * `at` gives. What `heard` says was played during pass `pass` is left out of
	 * it, since it sounded as it was played.
	 */
	schedule(
		from: number,
		to: number,
		at: (step: number) => number,
		pass: number,
		heard?: (played: Note | Point[]) => number | undefined
	): void;
	/** How loud a track is at this moment, from 0 to 1, or the whole board with no id. */
	peak(id?: string): number;
	/** Go quiet at once, for good. A new engine takes over. */
	kill(): void;
};

type Strip = {
	input: GainNode;
	pan: StereoPannerNode;
	verb: GainNode;
	echo: GainNode;
	meter: AnalyserNode | null;
};

/** What a short burst of an oscillator or of noise is made of. */
type Burst = {
	f?: number;
	to?: number;
	glide?: number;
	dur: number;
	vel?: number;
	att?: number;
	type?: OscillatorType;
	filter?: BiquadFilterType;
	lp?: number;
	q?: number;
	crush?: boolean;
};

/** A room to ring in: noise that dies away. */
function roomOf(ctx: BaseAudioContext, seconds: number): AudioBuffer {
	const length = Math.floor(ctx.sampleRate * seconds);
	const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
	for (let c = 0; c < 2; c++) {
		const data = buffer.getChannelData(c);
		for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
	}
	return buffer;
}

const THEREMIN_BASE = [36, 48, 60];

/** How loud the whole board is before the compressor. */
const MASTER = 0.62;

/**
 * An engine on one audio context. `tape()` gives the tape it plays, read
 * afresh each time, and `takes(id)` a voice take's sound. With `meters`,
 * each strip can say how loud it is.
 */
export function engine(
	ctx: BaseAudioContext,
	out: AudioNode,
	tape: () => Tape,
	takes: (id: string) => AudioBuffer | null = () => null,
	{ meters = false }: { meters?: boolean } = {}
): Engine {
	const rate = ctx.sampleRate;
	const white = ctx.createBuffer(1, rate * 2, rate);
	const crushed = ctx.createBuffer(1, rate * 2, rate);
	{
		const w = white.getChannelData(0);
		const c = crushed.getChannelData(0);
		let held = 0;
		for (let i = 0; i < w.length; i++) {
			w[i] = Math.random() * 2 - 1;
			// Noise that only changes now and then: the grit of a chip.
			if (i % 14 === 0) held = Math.random() > 0.5 ? 0.8 : -0.8;
			c[i] = held;
		}
	}

	const master = ctx.createGain();
	const squeeze = ctx.createDynamicsCompressor();
	master.gain.value = MASTER;
	squeeze.threshold.value = -20;
	squeeze.knee.value = 8;
	squeeze.ratio.value = 8;
	squeeze.attack.value = 0.003;
	squeeze.release.value = 0.2;

	const verb = ctx.createConvolver();
	const verbIn = ctx.createGain();
	verb.buffer = roomOf(ctx, 2.4);
	const delay = ctx.createDelay(2);
	const feedback = ctx.createGain();
	const delayIn = ctx.createGain();
	const dull = ctx.createBiquadFilter();
	dull.type = 'lowpass';
	dull.frequency.value = 3200;
	feedback.gain.value = 0.36;
	delay.delayTime.value = stepSeconds(tape().bpm) * 3;
	verbIn.connect(verb);
	verb.connect(master);
	delayIn.connect(delay);
	delay.connect(dull);
	dull.connect(feedback);
	feedback.connect(delay);
	dull.connect(master);
	master.connect(squeeze);
	squeeze.connect(out);

	const meterOf = () => {
		if (!meters) return null;
		const meter = ctx.createAnalyser();
		meter.fftSize = 256;
		return meter;
	};
	const whole = meterOf();
	if (whole) squeeze.connect(whole);
	const heard = new Float32Array(256);

	const strips = new Map<string, Strip>();
	const levelOf = (track: Track, soloing: boolean) =>
		track.mute || (soloing && !track.solo) ? 0 : (track.level / 100) ** 1.5;

	function strip(track: Track): Strip {
		let s = strips.get(track.id);
		if (s) return s;
		const input = ctx.createGain();
		const pan = ctx.createStereoPanner();
		const toVerb = ctx.createGain();
		const toEcho = ctx.createGain();
		const meter = meterOf();
		input.connect(pan);
		pan.connect(master);
		pan.connect(toVerb);
		pan.connect(toEcho);
		toVerb.connect(verbIn);
		toEcho.connect(delayIn);
		if (meter) pan.connect(meter);
		input.gain.value = levelOf(
			track,
			tape().tracks.some((t) => t.solo)
		);
		pan.pan.value = track.pan / 100;
		toVerb.gain.value = track.verb / 100;
		toEcho.gain.value = (track.echo / 100) * 0.8;
		s = { input, pan, verb: toVerb, echo: toEcho, meter };
		strips.set(track.id, s);
		return s;
	}

	function mix() {
		const now = tape();
		const t = ctx.currentTime;
		const soloing = now.tracks.some((track) => track.solo);
		for (const track of now.tracks) {
			const s = strip(track);
			s.input.gain.setTargetAtTime(levelOf(track, soloing), t, 0.02);
			s.pan.pan.setTargetAtTime(track.pan / 100, t, 0.02);
			s.verb.gain.setTargetAtTime(track.verb / 100, t, 0.03);
			s.echo.gain.setTargetAtTime((track.echo / 100) * 0.8, t, 0.03);
		}
		delay.delayTime.setTargetAtTime(stepSeconds(now.bpm) * 3, t, 0.05);
	}

	function peak(id?: string): number {
		const meter = id ? strips.get(id)?.meter : whole;
		if (!meter) return 0;
		meter.getFloatTimeDomainData(heard);
		let most = 0;
		for (let i = 0; i < heard.length; i++) most = Math.max(most, Math.abs(heard[i]));
		return Math.min(1, most);
	}

	/* ── What the sounds are built from ── */

	function tone(to: AudioNode, t: number, o: Burst) {
		const gain = ctx.createGain();
		const vel = o.vel ?? 0.5;
		gain.gain.setValueAtTime(0, t);
		gain.gain.linearRampToValueAtTime(vel, t + (o.att ?? 0.003));
		gain.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
		const osc = ctx.createOscillator();
		osc.type = o.type ?? 'sine';
		osc.frequency.setValueAtTime(o.f ?? 440, t);
		if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide ?? o.dur * 0.5));
		let node: AudioNode = osc;
		if (o.lp) {
			const filter = ctx.createBiquadFilter();
			filter.type = o.filter ?? 'lowpass';
			filter.frequency.value = o.lp;
			filter.Q.value = o.q ?? 0.7;
			osc.connect(filter);
			node = filter;
		}
		node.connect(gain);
		gain.connect(to);
		osc.start(t);
		osc.stop(t + o.dur + 0.05);
	}

	function noise(to: AudioNode, t: number, o: Burst) {
		const source = ctx.createBufferSource();
		source.buffer = o.crush ? crushed : white;
		source.loop = true;
		const filter = ctx.createBiquadFilter();
		filter.type = o.filter ?? 'bandpass';
		filter.frequency.value = o.f ?? 1000;
		filter.Q.value = o.q ?? 0.8;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, t);
		gain.gain.linearRampToValueAtTime(o.vel ?? 0.4, t + (o.att ?? 0.001));
		gain.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
		source.connect(filter);
		filter.connect(gain);
		gain.connect(to);
		source.start(t, Math.random());
		source.stop(t + o.dur + 0.05);
	}

	/** One note of the synth. With a length it ends by itself; without one it sounds until `off`. */
	function note(
		to: AudioNode,
		p: Patch,
		f: number,
		t: number,
		seconds: number | null,
		vel = 0.7
	): Voice {
		const attack = 0.003 + p.attack ** 2 * 1.2;
		const release = 0.04 + p.release ** 2 * 2.6;
		const top = vel * 0.3 * (1 - p.thick * 0.3);
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, t);
		gain.gain.linearRampToValueAtTime(top, t + attack);
		gain.gain.setTargetAtTime(top * p.hold, t + attack, p.hold < 0.05 ? release / 3 : 0.12);
		const filter = ctx.createBiquadFilter();
		filter.type = 'lowpass';
		filter.Q.value = 0.4 + p.bite * 9;
		const open = 110 * 2 ** (p.cutoff * 7.2);
		filter.frequency.setValueAtTime(Math.min(17000, open * (1 + p.bite * 7)), t);
		filter.frequency.setTargetAtTime(Math.min(17000, open), t + attack, 0.05 + release * 0.15);
		filter.connect(gain);
		gain.connect(to);

		const all: OscillatorNode[] = [];
		const tuned: OscillatorNode[] = [];
		const add = (type: OscillatorType, times: number, cents: number, level: number) => {
			const osc = ctx.createOscillator();
			const part = ctx.createGain();
			osc.type = type;
			osc.frequency.value = f * times;
			osc.detune.value = cents;
			part.gain.value = level;
			osc.connect(part);
			part.connect(filter);
			all.push(osc);
			tuned.push(osc);
			return osc;
		};
		const main = add(p.wave, 1, 0, 1);
		if (p.thick > 0.02) {
			add(p.wave, 1, p.thick * 22, 0.6);
			add(p.wave, 1, -p.thick * 22, 0.6);
		}
		if (p.sub > 0.02) add('sine', 0.5, 0, p.sub * 0.9);
		if (p.bell > 0.02) {
			// A second oscillator shakes the first one's pitch, hard at the start: the ring of a bell.
			const ring = ctx.createOscillator();
			const depth = ctx.createGain();
			ring.frequency.value = f * 3.5;
			depth.gain.setValueAtTime(f * p.bell * 5, t);
			depth.gain.setTargetAtTime(f * p.bell * 0.4, t, 0.08 + release * 0.1);
			ring.connect(depth);
			depth.connect(main.frequency);
			all.push(ring);
		}
		if (p.wobble > 0.02) {
			const slow = ctx.createOscillator();
			const depth = ctx.createGain();
			slow.frequency.value = 5.5;
			depth.gain.setValueAtTime(0, t);
			depth.gain.linearRampToValueAtTime(p.wobble * 45, t + 0.25);
			slow.connect(depth);
			for (const osc of tuned) depth.connect(osc.detune);
			all.push(slow);
		}
		for (const osc of all) osc.start(t);
		let ended = false;
		const off = (at: number) => {
			if (ended) return;
			ended = true;
			const from = Math.max(at, t + attack + 0.01);
			gain.gain.setTargetAtTime(0, from, release / 4);
			for (const osc of all) osc.stop(from + release * 1.5 + 0.1);
		};
		if (seconds !== null) off(t + seconds);
		return { off: (at = ctx.currentTime) => off(at) };
	}

	function drum(to: AudioNode, kit: KitId, id: string, t: number, vel = 1) {
		const hp = 'highpass' as const;
		const lp = 'lowpass' as const;
		if (id === 'kick') {
			if (kit === 'paper') {
				tone(to, t, { f: 150, to: 45, glide: 0.1, dur: 0.38, vel });
				noise(to, t, { filter: lp, f: 1400, dur: 0.015, vel: 0.3 * vel });
			}
			if (kit === 'boom') {
				tone(to, t, { f: 125, to: 41, glide: 0.14, dur: 0.75, vel: 1.1 * vel });
				noise(to, t, { f: 2500, dur: 0.008, vel: 0.2 * vel });
			}
			if (kit === 'chip')
				tone(to, t, { type: 'triangle', f: 210, to: 40, glide: 0.08, dur: 0.22, vel });
			if (kit === 'desk') {
				tone(to, t, { f: 95, to: 52, glide: 0.06, dur: 0.17, vel: 0.9 * vel });
				noise(to, t, { f: 3000, dur: 0.012, vel: 0.3 * vel });
			}
		}
		if (id === 'snare') {
			if (kit === 'paper') {
				noise(to, t, { f: 1700, q: 0.7, dur: 0.18, vel: 0.55 * vel });
				tone(to, t, { type: 'triangle', f: 210, to: 160, dur: 0.09, vel: 0.35 * vel });
			}
			if (kit === 'boom') {
				noise(to, t, { filter: hp, f: 1400, dur: 0.22, vel: 0.5 * vel });
				tone(to, t, { type: 'triangle', f: 190, to: 150, dur: 0.13, vel: 0.45 * vel });
			}
			if (kit === 'chip') {
				noise(to, t, { crush: true, filter: hp, f: 900, dur: 0.14, vel: 0.45 * vel });
				tone(to, t, { type: 'square', f: 300, to: 120, glide: 0.05, dur: 0.06, vel: 0.12 * vel });
			}
			if (kit === 'desk') {
				noise(to, t, { filter: hp, f: 1800, dur: 0.07, vel: 0.45 * vel });
				tone(to, t, { f: 420, dur: 0.03, vel: 0.2 * vel });
			}
		}
		if (id === 'hat') {
			if (kit === 'paper') noise(to, t, { filter: hp, f: 7500, dur: 0.045, vel: 0.26 * vel });
			if (kit === 'boom') noise(to, t, { filter: hp, f: 9000, dur: 0.04, vel: 0.24 * vel });
			if (kit === 'chip') {
				noise(to, t, { crush: true, filter: hp, f: 7000, dur: 0.035, vel: 0.2 * vel });
			}
			if (kit === 'desk') noise(to, t, { f: 9500, q: 1.5, dur: 0.02, vel: 0.32 * vel });
		}
		if (id === 'open') {
			if (kit === 'paper') noise(to, t, { filter: hp, f: 6500, dur: 0.3, vel: 0.2 * vel });
			if (kit === 'boom') noise(to, t, { filter: hp, f: 8000, dur: 0.4, vel: 0.2 * vel });
			if (kit === 'chip') {
				noise(to, t, { crush: true, filter: hp, f: 6000, dur: 0.2, vel: 0.17 * vel });
			}
			if (kit === 'desk') {
				for (const late of [0, 0.03, 0.06]) {
					noise(to, t + late, { f: 8000, q: 2, dur: 0.03, vel: 0.2 * vel });
				}
			}
		}
		if (id === 'clap') {
			if (kit === 'paper' || kit === 'boom') {
				const f = kit === 'boom' ? 1000 : 1200;
				for (const late of [0, 0.012, 0.024]) {
					noise(to, t + late, { f, q: 1, dur: 0.03, vel: 0.4 * vel });
				}
				noise(to, t + 0.03, { f: 1200, q: 1, dur: kit === 'boom' ? 0.24 : 0.16, vel: 0.25 * vel });
			}
			if (kit === 'chip') noise(to, t, { crush: true, f: 1500, dur: 0.09, vel: 0.4 * vel });
			if (kit === 'desk') noise(to, t, { f: 2600, q: 3, dur: 0.035, vel: 0.55 * vel });
		}
		if (id === 'tap') {
			if (kit === 'paper') {
				tone(to, t, { f: 780, dur: 0.07, vel: 0.35 * vel });
				noise(to, t, { f: 2000, q: 4, dur: 0.02, vel: 0.25 * vel });
			}
			if (kit === 'boom') {
				for (const f of [540, 800]) {
					tone(to, t, {
						type: 'square',
						f,
						dur: 0.2,
						vel: 0.12 * vel,
						lp: 700,
						filter: 'bandpass',
						q: 3
					});
				}
			}
			if (kit === 'chip')
				tone(to, t, { type: 'square', f: 1200, to: 900, dur: 0.05, vel: 0.12 * vel });
			if (kit === 'desk') noise(to, t, { f: 4000, q: 6, dur: 0.014, vel: 0.55 * vel });
		}
	}

	/** The site's own noises, tuned to the tape so they sit in whatever is playing. */
	function site(to: AudioNode, id: string, t: number, vel = 1) {
		const now = tape();
		const pluck = PATCHES.pluck.patch;
		const hz = (degree: number) => hzOf(now, degree, 72);
		if (id === 'knock') {
			tone(to, t, { f: 120, to: 70, glide: 0.08, dur: 0.1, vel: 0.7 * vel });
			noise(to, t, { f: 900, q: 2, dur: 0.03, vel: 0.3 * vel });
		}
		if (id === 'cluck') {
			tone(to, t, {
				type: 'square',
				f: 700,
				to: 380,
				glide: 0.07,
				dur: 0.09,
				vel: 0.2 * vel,
				lp: 3000
			});
			tone(to, t + 0.07, {
				type: 'square',
				f: 820,
				to: 420,
				glide: 0.08,
				dur: 0.11,
				vel: 0.18 * vel,
				lp: 3000
			});
		}
		if (id === 'pop') {
			tone(to, t, {
				type: 'triangle',
				f: hz(7),
				to: hz(10),
				glide: 0.05,
				dur: 0.1,
				vel: 0.4 * vel
			});
			noise(to, t, { f: 3400, dur: 0.01, vel: 0.2 * vel });
		}
		if (id === 'ding') note(to, PATCHES.glass.patch, hz(4), t, 0.1, 0.7 * vel);
		if (id === 'stamp') {
			tone(to, t, { f: 110, to: 60, glide: 0.07, dur: 0.14, vel: 0.6 * vel });
			noise(to, t, { f: 1600, dur: 0.04, vel: 0.4 * vel });
			note(to, pluck, hz(4), t + 0.02, 0.1, 0.5 * vel);
		}
		if (id === 'mark') {
			[2, 4, 7].forEach((degree, i) => note(to, pluck, hz(degree), t + i * 0.03, 0.2, 0.45 * vel));
		}
	}

	function play(
		track: Track,
		pitch: number,
		time: number,
		seconds: number | null,
		loud = 0.8
	): Voice | undefined {
		const to = strip(track).input;
		if (track.kind === 'drums') {
			const piece = PIECES[pitch];
			if (piece) drum(to, track.kit ?? 'paper', piece.id, time, loud);
			return undefined;
		}
		if (track.kind === 'pads') {
			const pad = PADS[pitch];
			if (!pad) return undefined;
			if (pitch < 6) site(to, pad.id, time, loud);
			else drum(to, track.kit ?? 'paper', pad.id, time, loud);
			return undefined;
		}
		if (track.kind === 'theremin' || track.kind === 'voice') return undefined;
		const patch = track.patch ?? PATCHES.pluck.patch;
		return note(to, patch, hzOf(tape(), pitch, baseOf(track)), time, seconds, loud);
	}

	/* ── The theremin: one voice whose pitch follows across and whose loudness follows up ── */

	function pitchAt(track: Track, across: number): number {
		const now = tape();
		const low = hzOf(now, 0, THEREMIN_BASE[track.range ?? 1]);
		const f = low * 2 ** (across * 2);
		if (track.snap === false) return f;
		// The nearest note of the scale in the two octaves the pad covers.
		const size = SCALES[now.scale].steps.length;
		const want = Math.log2(f / low) * 12;
		let best = 0;
		let gap = Infinity;
		for (let degree = 0; degree <= size * 2; degree++) {
			const semis = midiOf(now, degree, 0) - midiOf(now, 0, 0);
			if (Math.abs(semis - want) < gap) {
				gap = Math.abs(semis - want);
				best = semis;
			}
		}
		return low * 2 ** (best / 12);
	}

	const loudAt = (up: number) => Math.max(0, up) ** 1.6 * 0.3;

	function voice(track: Track, t: number) {
		const a = ctx.createOscillator();
		const b = ctx.createOscillator();
		const edge = ctx.createGain();
		const filter = ctx.createBiquadFilter();
		const gain = ctx.createGain();
		const slow = ctx.createOscillator();
		const depth = ctx.createGain();
		a.type = 'sine';
		b.type = track.tone === 'reed' ? 'sawtooth' : 'triangle';
		edge.gain.value = track.tone === 'reed' ? 0.3 : track.tone === 'pure' ? 0 : 0.22;
		filter.type = 'lowpass';
		filter.frequency.value = 1800;
		gain.gain.value = 0;
		slow.frequency.value = 5.2;
		depth.gain.value = ((track.vib ?? 35) / 100) * 38;
		slow.connect(depth);
		depth.connect(a.detune);
		depth.connect(b.detune);
		a.connect(filter);
		b.connect(edge);
		edge.connect(filter);
		filter.connect(gain);
		gain.connect(strip(track).input);
		for (const osc of [a, b, slow]) osc.start(t);
		return { a, b, slow, filter, gain };
	}

	function open(track: Track, across: number, up: number): Slide {
		const v = voice(track, ctx.currentTime);
		const first = pitchAt(track, across);
		v.a.frequency.value = first;
		v.b.frequency.value = first;
		const move = (x: number, y: number) => {
			const now = ctx.currentTime;
			const f = pitchAt(track, x);
			const glide = track.snap === false ? 0.012 : 0.035;
			v.a.frequency.setTargetAtTime(f, now, glide);
			v.b.frequency.setTargetAtTime(f, now, glide);
			v.gain.gain.setTargetAtTime(loudAt(y), now, 0.025);
			v.filter.frequency.setTargetAtTime(500 + y * 3500, now, 0.03);
		};
		move(across, up);
		return {
			move,
			close() {
				const now = ctx.currentTime;
				v.gain.gain.setTargetAtTime(0, now, 0.04);
				for (const osc of [v.a, v.b, v.slow]) osc.stop(now + 0.4);
			}
		};
	}

	/** A recorded sweep of the theremin, played at the times `at` gives. */
	function sweep(track: Track, points: Point[], at: (step: number) => number) {
		const start = at(points[0][0]);
		const v = voice(track, start);
		const first = pitchAt(track, points[0][1]);
		v.a.frequency.setValueAtTime(first, start);
		v.b.frequency.setValueAtTime(first, start);
		v.gain.gain.setValueAtTime(0, start);
		let last = start;
		for (const [step, across, up] of points) {
			const t = Math.max(at(step), last + 0.004);
			const f = pitchAt(track, across);
			v.a.frequency.linearRampToValueAtTime(f, t);
			v.b.frequency.linearRampToValueAtTime(f, t);
			v.gain.gain.linearRampToValueAtTime(loudAt(up), t);
			v.filter.frequency.linearRampToValueAtTime(500 + up * 3500, t);
			last = t;
		}
		v.gain.gain.linearRampToValueAtTime(0, last + 0.06);
		for (const osc of [v.a, v.b, v.slow]) osc.stop(last + 0.12);
	}

	function click(time: number, accent: boolean) {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = 'square';
		osc.frequency.value = accent ? 1760 : 1175;
		gain.gain.setValueAtTime(0.09, time);
		gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
		osc.connect(gain);
		// Past the master, so the click is never in the levels or the echo.
		gain.connect(squeeze);
		osc.start(time);
		osc.stop(time + 0.06);
	}

	function schedule(
		from: number,
		to: number,
		at: (step: number) => number,
		pass: number,
		heardIn: (played: Note | Point[]) => number | undefined = () => undefined
	) {
		const now = tape();
		const step = stepSeconds(now.bpm);
		for (const track of now.tracks) {
			if (track.kind === 'theremin') {
				for (const points of track.sweeps ?? []) {
					const starts = points[0]?.[0];
					if (points.length > 1 && starts >= from && starts < to && heardIn(points) !== pass) {
						sweep(track, points, at);
					}
				}
				continue;
			}
			if (track.kind === 'voice') {
				const sound = track.take ? takes(track.take) : null;
				if (sound && from <= 0 && to > 0) {
					const source = ctx.createBufferSource();
					source.buffer = sound;
					source.connect(strip(track).input);
					source.start(Math.max(at(0), ctx.currentTime), (track.nudge ?? 60) / 1000);
				}
				continue;
			}
			for (const played of track.notes) {
				if (played[0] >= from && played[0] < to && heardIn(played) !== pass) {
					play(track, played[1], at(played[0]), played[2] * step, played[3]);
				}
			}
		}
	}

	function kill() {
		master.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
		setTimeout(() => {
			try {
				squeeze.disconnect();
			} catch {
				// It had already been taken down.
			}
		}, 250);
	}

	return { mix, play, open, click, schedule, peak, kill };
}
