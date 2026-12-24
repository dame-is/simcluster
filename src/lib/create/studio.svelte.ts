/**
 * The music board in the Create room, as it stands: the tape that is open, the
 * tapes this browser keeps, whether the tape is playing or being recorded
 * onto, and which modules are unfolded. There is one for the whole
 * visit, so the tape is still there when someone walks out of the room and
 * back in.
 *
 * Everything that decides what a change does is in the plain files beside
 * this one, which are tested: ./tape.ts (the tape and its changes),
 * ./clock.ts (which step sounds when), ./patterns.ts (the dice), ./shelf.ts
 * (what the browser keeps), ./link.ts (a tape in a link) and ./group.ts (a
 * tape from the group's shelf). This file holds the state, the browser's
 * audio (./sounds.ts) and the timers.
 *
 * A tape is kept in this browser a moment after every change, so nothing is
 * lost by not pressing Save. Save keeps it at once and says so, and makes a
 * tape that came from a link or from the group's shelf one of this
 * browser's own. Nothing here writes to the group's rooms space: putting a
 * tape on the group's shelf is asked for by someone, and ./group.svelte.ts
 * does it.
 */

import type { ShelfTape } from '#lib/data/types.ts';

import { player } from '#lib/listening/player.svelte.ts';
import { keepsWords } from '#lib/update/stake.ts';
import { due, inLoop, placed, positionAt, retimed, started, type Clock } from './clock.ts';
import { taken } from './group.ts';
import { packed, tapeHref, unpacked } from './link.ts';
import { rolled } from './patterns.ts';
import { sameMusic } from './record.ts';
import { drawn, drawnSeconds, fileOf } from './render.ts';
import {
	EMPTY,
	keeping,
	SHELF_KEY,
	shelfFrom,
	stored,
	without,
	type Shelf,
	type Snap
} from './shelf.ts';
import { engine, type Engine, type Slide } from './sounds.ts';
import { dropTakesBut, keepTake, takeOf } from './takes.ts';
import {
	blank,
	cleared,
	copyOf,
	hasNote,
	LIMITS,
	loopSeconds,
	loopSteps,
	resized,
	stepSeconds,
	STEPS,
	swingAt,
	toggled,
	trackOf,
	withNote,
	withTrack,
	type Bars,
	type ModuleId,
	type Note,
	type Patch,
	type Point,
	type Tape,
	type Track
} from './tape.ts';
import { peaksOf } from './wav.ts';

/** What a part of the board is told on every frame: how loud things are, and where the tape is. */
export type Frame = {
	peak(id?: string): number;
	/** How far through the loop the tape is, from 0 to 1, or null when it is not playing. */
	through: number | null;
};

/** How many times round a tape goes in a file or in the site's player. */
const ROUNDS = 4;

const newId = () => Math.random().toString(36).slice(2, 10) || 'a';
const quarter = (value: number) => Math.round(value * 4) / 4;
const hundredth = (value: number) => Math.round(value * 100) / 100;

class Studio {
	/** Whether the shelf has been read from the browser. */
	ready = $state(false);
	shelf = $state.raw<Shelf>(EMPTY);
	tape = $state.raw<Tape>(blank('first', 0));
	/** Whether the tape came from a link or from the group's shelf, and is not among this browser's yet. */
	visiting = $state(false);
	/** Whose tape is being visited, when it came from the group's shelf: null for one from a link. */
	guest = $state.raw<{ by: string; mine: boolean } | null>(null);
	/** The modules that are unfolded, by their tracks' ids. */
	unfolded = $state.raw<readonly string[]>([]);
	/** The module the keyboard plays: the one last opened or touched. */
	armed = $state<string | null>(null);

	playing = $state(false);
	recording = $state(false);
	/** The beats left of the count-in before recording, or 0. */
	count = $state(0);
	/** The step that is sounding, or -1. */
	step = $state(-1);
	/** The voice module a take is being recorded on, if one is. */
	taking = $state<string | null>(null);
	/** Whether the tape is being drawn into a sound file. */
	drawing = $state(false);
	canUndo = $state(false);
	/** A line for the deck's display, which goes after a few seconds. */
	said = $state('');

	/** The tape as it was when Save was last pressed. */
	#savedAs = $state.raw<Tape | null>(null);
	/** Whether the open tape is as it was when it was last saved by hand: the cap says so until it changes. */
	readonly saved = $derived(!this.visiting && this.#savedAs === this.tape);

	#undo: Tape[] = [];
	#ctx: AudioContext | null = null;
	#engine: Engine | null = null;
	#clock: Clock = started(0, false);
	#timer = 0;
	#raf = 0;
	#saving = 0;
	#saidTimer = 0;
	/** What was played by hand during which pass, so it is not sounded twice in it. */
	#heard = new WeakMap<object, number>();
	#takes = new Map<string, AudioBuffer>();
	#held = new Set<() => void>();
	#watchers = new Set<(frame: Frame) => void>();
	#seeds = new Map<string, number>();
	#playerUrl: string | null = null;
	#players = new Map<string, (figure: number) => (() => void) | void>();
	/** How many frames in a row the board has been silent and still. */
	#quiet = 0;

	track = (id: string | null): Track | undefined =>
		this.tape.tracks.find((track) => track.id === id);

	readonly full = $derived(this.tape.tracks.length >= LIMITS.tracks);

	say(text: string) {
		this.said = text;
		clearTimeout(this.#saidTimer);
		this.#saidTimer = window.setTimeout(() => (this.said = ''), 5200);
	}

	/* ── The shelf ── */

	/** Read what this browser kept. A first visit starts with a drum machine and a synth, both empty. */
	load(now = Date.now()) {
		if (this.ready) return;
		let kept: string | null = null;
		try {
			kept = localStorage.getItem(SHELF_KEY);
		} catch {
			// A browser that keeps nothing: the tape lasts as long as the tab.
		}
		this.shelf = shelfFrom(kept, now);
		const open = this.shelf.tapes.find((tape) => tape.id === this.shelf.open);
		this.#show(open ?? this.shelf.tapes[0] ?? this.#first(now));
		this.ready = true;
		void dropTakesBut(this.#wantedTakes());
	}

	#first(now: number): Tape {
		let tape = blank(newId(), now, 'First tape');
		for (const module of ['drums', 'synth'] as const) {
			tape = { ...tape, tracks: [...tape.tracks, trackOf(module, tape, newId())] };
		}
		return tape;
	}

	#wantedTakes(): Set<string> {
		const wanted = new Set<string>();
		for (const tape of [this.tape, ...this.shelf.tapes]) {
			for (const track of tape.tracks) if (track.take) wanted.add(track.take);
		}
		return wanted;
	}

	/** Put a tape on the board in place of the one that was there. */
	#show(tape: Tape, visiting = false, guest: Studio['guest'] = null) {
		this.stop();
		this.tape = tape;
		this.visiting = visiting;
		this.guest = visiting ? guest : null;
		// What was said was about the tape that was there.
		this.said = '';
		this.#undo = [];
		this.canUndo = false;
		this.unfolded = tape.tracks[0] ? [tape.tracks[0].id] : [];
		this.armed = tape.tracks[0]?.id ?? null;
		this.#engine?.kill();
		this.#engine = null;
		for (const track of tape.tracks) if (track.take) void this.#fetchTake(track.take);
	}

	async #fetchTake(id: string) {
		if (this.#takes.has(id)) return;
		const take = await takeOf(id);
		if (!take) return;
		const sound = new AudioBuffer({
			length: take.samples.length,
			sampleRate: take.rate,
			numberOfChannels: 1
		});
		sound.getChannelData(0).set(take.samples);
		this.#takes.set(id, sound);
	}

	#save() {
		clearTimeout(this.#saving);
		this.#saving = window.setTimeout(() => this.#flush(), 300);
	}

	/** Write the shelf to the browser now, with the tape that is open on it. Says whether the browser took it. */
	#flush(): boolean {
		clearTimeout(this.#saving);
		if (!this.ready) return false;
		const shelf = this.visiting
			? this.shelf
			: keeping({ ...this.shelf, open: this.tape.id }, this.tape);
		this.shelf = shelf;
		try {
			localStorage.setItem(SHELF_KEY, stored(shelf));
			return true;
		} catch {
			this.say('This browser has no room left to keep tapes.');
			return false;
		}
	}

	/**
	 * Save the open tape with this browser's tapes now. The board keeps it a
	 * moment after every change as it is, so this is the same keeping, asked
	 * for and answered. A tape that came from a link or from the group's
	 * shelf becomes one of this browser's own.
	 */
	save() {
		if (!this.ready) return;
		this.visiting = false;
		if (!this.#flush()) return;
		this.#savedAs = this.tape;
		this.say('Saved with your tapes.');
	}

	/** A new, empty tape on the board. The one that was there stays on the shelf. */
	fresh() {
		this.#flush();
		this.#show(blank(newId(), Date.now()));
		this.#flush();
	}

	openTape(id: string) {
		this.#flush();
		const tape = this.shelf.tapes.find((t) => t.id === id);
		if (!tape || tape.id === this.tape.id) return;
		this.#show(tape);
		this.#flush();
	}

	/** Take a tape off the shelf. If it was the one open, the next one opens, or a new one. */
	removeTape(id: string) {
		this.#flush();
		this.shelf = without(this.shelf, id);
		if (this.tape.id === id) this.#show(this.shelf.tapes[0] ?? blank(newId(), Date.now()));
		this.#flush();
		void dropTakesBut(this.#wantedTakes());
	}

	/** A copy of the open tape, to change without changing the one it came from. */
	copy() {
		this.#flush();
		this.#show(copyOf(this.tape, newId(), Date.now(), newId));
		this.#flush();
		this.say('This is a copy. The one it came from is still with your tapes.');
	}

	/** Open the tape in a link. It is not on the shelf until it is kept or changed. */
	async openLink(text: string): Promise<boolean> {
		const tape = await unpacked(text, Date.now(), newId);
		if (!tape) return false;
		this.#flush();
		this.#show(tape, true);
		return true;
	}

	/**
	 * Open a tape from the group's shelf (./group.ts). It is not among this
	 * browser's tapes until it is kept or changed, unless it is the member's
	 * own and this browser already has it as it is on the shelf: then the
	 * browser's is opened, with whatever voice it has.
	 */
	openShelf(entry: ShelfTape, mine: boolean) {
		this.#flush();
		const own = mine
			? this.shelf.tapes.find((t) => t.shelved === entry.id && sameMusic(t, entry.tape))
			: undefined;
		if (own) {
			if (own.id !== this.tape.id || this.visiting) this.#show(own);
			this.#flush();
			return;
		}
		this.#show(taken(entry, mine, newId(), newId), true, { by: entry.by.name, mine });
	}

	/**
	 * Remember that one of this browser's tapes is on the group's shelf, by
	 * the id it has there, so that it can be changed there later. The tape is
	 * the open one or any other the browser keeps.
	 */
	shelvedAs(tape: string, id: string) {
		if (tape === this.tape.id && !this.visiting) {
			const saved = this.saved;
			this.tape = { ...this.tape, shelved: id };
			// Where it is on the shelf is not a change to the tape: a saved one is still saved.
			if (saved) this.#savedAs = this.tape;
		} else {
			const kept = this.shelf.tapes.find((t) => t.id === tape);
			if (!kept) return;
			this.shelf = keeping(this.shelf, { ...kept, shelved: id });
		}
		this.#flush();
	}

	/** Put the tape that came from a link or the group's shelf with this browser's own. */
	keep() {
		if (!this.visiting) return;
		this.visiting = false;
		this.#flush();
		this.say('It is with your tapes.');
	}

	/** Put away the tape that was being visited, and go back to one of this browser's own. */
	putAway() {
		if (!this.visiting) return;
		this.#show(this.shelf.tapes[0] ?? this.#first(Date.now()));
		this.#flush();
	}

	/* ── Changing the tape ── */

	/** Remember the tape as it is, for undo. Called once before a change, or a run of them. */
	mark() {
		if (this.#undo.at(-1) !== this.tape) {
			this.#undo.push(this.tape);
			if (this.#undo.length > 80) this.#undo.shift();
		}
		this.canUndo = true;
	}

	#put(tape: Tape, mark = true) {
		if (tape === this.tape) return;
		if (mark) this.mark();
		this.tape = { ...tape, changed: Date.now() };
		// A tape from a link belongs to whoever changes it.
		this.visiting = false;
		this.#engine?.mix();
		this.#save();
	}

	undo() {
		const was = this.#undo.pop();
		this.canUndo = this.#undo.length > 0;
		if (!was) return;
		// Undo takes back music, and not where the tape stands with the group's shelf.
		const { shelved, source } = this.tape;
		this.tape = {
			...was,
			changed: Date.now(),
			...(shelved ? { shelved } : {}),
			...(source ? { source } : {})
		};
		this.unfolded = this.unfolded.filter((id) => this.track(id));
		if (!this.track(this.armed)) this.armed = this.tape.tracks[0]?.id ?? null;
		this.#engine?.mix();
		this.#save();
	}

	/** Change the tape's name, tempo, swing, key or scale. */
	set(change: Partial<Pick<Tape, 'name' | 'bpm' | 'swing' | 'key' | 'scale'>>, mark = true) {
		const was = stepSeconds(this.tape.bpm);
		this.#put({ ...this.tape, ...change }, mark);
		// The tape goes on from where it is at the new pace.
		if (this.playing && this.#ctx && change.bpm !== undefined) {
			this.#clock = retimed(this.#clock, this.#ctx.currentTime, was);
		}
	}

	setBars(bars: Bars) {
		this.#put(resized(this.tape, bars));
	}

	add(module: ModuleId) {
		if (this.full) {
			this.say(`The board holds ${LIMITS.tracks} modules. Take one off to add another.`);
			return;
		}
		const track = trackOf(module, this.tape, newId());
		this.#put({ ...this.tape, tracks: [...this.tape.tracks, track] });
		this.unfolded = [...this.unfolded, track.id];
		this.armed = track.id;
	}

	remove(id: string) {
		this.#put({ ...this.tape, tracks: this.tape.tracks.filter((track) => track.id !== id) });
		this.unfolded = this.unfolded.filter((other) => other !== id);
		if (this.armed === id) this.armed = this.tape.tracks[0]?.id ?? null;
	}

	/** Change a module's settings: its name, level, sends, kit and the like. */
	tune(id: string, change: Partial<Track>, mark = true) {
		this.#put(
			withTrack(this.tape, id, (track) => ({ ...track, ...change })),
			mark
		);
	}

	/** Turn the knobs of a synth's sound. */
	shape(id: string, change: Partial<Patch>, mark = true) {
		this.#put(
			withTrack(this.tape, id, (track) =>
				track.patch ? { ...track, patch: { ...track.patch, ...change } } : track
			),
			mark
		);
	}

	clear(id: string) {
		this.#put(withTrack(this.tape, id, cleared));
	}

	/** Roll the dice: a part written for the module, a different one each press. */
	roll(id: string) {
		const seed = (this.#seeds.get(id) ?? Math.floor(Math.random() * 997)) + 1;
		this.#seeds.set(id, seed);
		this.#put(withTrack(this.tape, id, (track) => rolled(track, this.tape, seed)));
	}

	/** A square of a grid pressed. A note put there sounds, unless the tape is playing and will say it. */
	toggle(id: string, step: number, pitch: number, length = 1, loud = 0.85) {
		const track = this.track(id);
		if (!track) return;
		const adding = !hasNote(track, step, pitch);
		if (adding && track.notes.length >= LIMITS.notes) {
			this.say('That module is full. Clear some of it to put more on.');
			return;
		}
		this.#put(withTrack(this.tape, id, (t) => toggled(t, step, pitch, length, loud)));
		this.armed = id;
		if (adding && !this.playing) {
			const sound = this.sound();
			sound.play(track, pitch, this.#ctx!.currentTime, length * stepSeconds(this.tape.bpm), loud);
		}
	}

	/* ── Folding ── */

	isOpen = (id: string) => this.unfolded.includes(id);

	fold(id: string, open = !this.isOpen(id)) {
		this.unfolded = open
			? [...this.unfolded.filter((other) => other !== id), id]
			: this.unfolded.filter((other) => other !== id);
		if (open) this.armed = id;
	}

	foldAll() {
		this.unfolded = [];
	}

	unfoldAll() {
		this.unfolded = this.tape.tracks.map((track) => track.id);
	}

	/* ── Sound and time ── */

	/** The engine, made on the first press, and woken if the browser put it to sleep. */
	sound(): Engine {
		if (!this.#ctx) {
			const Context =
				window.AudioContext ??
				(window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
			this.#ctx = new Context();
		}
		if (this.#ctx.state === 'suspended') void this.#ctx.resume();
		this.#engine ??= engine(
			this.#ctx,
			this.#ctx.destination,
			() => this.tape,
			(id) => this.#takes.get(id) ?? null,
			{ meters: true }
		);
		this.#watch();
		return this.#engine;
	}

	start(countIn = false) {
		const sound = this.sound();
		// One thing plays at a time: the site's player gives way to the board.
		if (player.playing) player.toggle();
		this.#heard = new WeakMap();
		sound.mix();
		this.#clock = started(this.#ctx!.currentTime + 0.1, countIn);
		this.playing = true;
		this.#tick();
		this.#timer = window.setInterval(() => this.#tick(), 25);
		this.#watch();
	}

	/** Send to the sound whatever is due in the next moment. */
	#tick() {
		const ctx = this.#ctx;
		const sound = this.#engine;
		if (!ctx || !sound) return;
		const tape = this.tape;
		const step = stepSeconds(tape.bpm);
		const length = loopSteps(tape);
		const { steps, clock } = due(this.#clock, ctx.currentTime + 0.12, step);
		this.#clock = clock;
		for (const { step: count, time } of steps) {
			if (count < 0) {
				if (count % 4 === 0) sound.click(time, count === -STEPS);
				continue;
			}
			const { at, pass } = inLoop(count, length);
			const late = swingAt(tape, at);
			sound.schedule(
				at,
				at + 1,
				(s) => time + (s - at) * step + late,
				pass,
				(played) => this.#heard.get(played)
			);
			if (this.shelf.click && at % 4 === 0) sound.click(time, at % STEPS === 0);
		}
	}

	stop() {
		if (!this.playing) return;
		clearInterval(this.#timer);
		this.playing = false;
		this.recording = false;
		this.count = 0;
		this.step = -1;
		for (const release of [...this.#held]) release();
		// What is still ringing or waiting is cut, and a new engine takes over.
		this.#engine?.kill();
		this.#engine = null;
		this.#flush();
	}

	/** Play the tape, or stop it. */
	playOrStop() {
		if (this.playing) this.stop();
		else this.start();
	}

	/** Start or stop recording. Started from silence, it counts a bar in first. */
	record() {
		if (this.recording) {
			this.recording = false;
			return;
		}
		if (!this.tape.tracks.length) {
			this.say('Put a module on the board first.');
			return;
		}
		this.mark();
		this.recording = true;
		if (!this.playing) this.start(true);
	}

	setClick(click: boolean) {
		this.shelf = { ...this.shelf, click };
		this.#save();
	}

	setSnap(snap: Snap) {
		this.shelf = { ...this.shelf, snap };
		this.#save();
	}

	/** Be told on every frame while there is sound to show. Returns the way to stop being told. */
	watch(told: (frame: Frame) => void): () => void {
		this.#watchers.add(told);
		this.#watch();
		return () => this.#watchers.delete(told);
	}

	#watch() {
		this.#quiet = 0;
		if (this.#raf || typeof requestAnimationFrame === 'undefined') return;
		const frame = () => {
			this.#raf = 0;
			const ctx = this.#ctx;
			const sound = this.#engine;
			if (!ctx || (!this.playing && !this.#watchers.size)) return;
			let through: number | null = null;
			if (this.playing) {
				const position = positionAt(this.#clock, ctx.currentTime, stepSeconds(this.tape.bpm));
				const length = loopSteps(this.tape);
				if (position < 0) {
					const count = Math.ceil(-position / 4);
					if (count !== this.count) this.count = count;
					if (this.step !== -1) this.step = -1;
				} else {
					const at = inLoop(position, length).at;
					through = at / length;
					if (this.count) this.count = 0;
					if (Math.floor(at) !== this.step) this.step = Math.floor(at);
				}
			}
			const told: Frame = { peak: (id) => sound?.peak(id) ?? 0, through };
			for (const watcher of this.#watchers) watcher(told);
			// Once nothing has sounded for a second and a half there is nothing to show, until the next press.
			this.#quiet = this.playing || told.peak() > 0.001 ? 0 : this.#quiet + 1;
			if (this.#quiet > 90) return;
			this.#raf = requestAnimationFrame(frame);
		};
		this.#raf = requestAnimationFrame(frame);
	}

	/* ── Playing from the computer's keyboard ── */

	/**
	 * An instrument that is unfolded says what a figure on the keyboard plays on
	 * it: `play` is given 0 for the 1 key up to 9 for the 0 key, sounds it, and
	 * may hand back what to do when the key comes up. Returns the way to take
	 * the instrument off again.
	 */
	plays(id: string, play: (figure: number) => (() => void) | void): () => void {
		this.#players.set(id, play);
		return () => {
			if (this.#players.get(id) === play) this.#players.delete(id);
		};
	}

	/** A figure pressed: played on the module the keyboard plays, if its instrument is out. */
	finger(figure: number): (() => void) | void {
		return this.armed ? this.#players.get(this.armed)?.(figure) : undefined;
	}

	/* ── Playing by hand ── */

	/** Write a note where it was played, if the tape is recording. */
	#stamp(track: Track, pitch: number, length: number, loud: number) {
		if (!this.recording || !this.playing || !this.#ctx) return null;
		const tape = this.tape;
		const position = positionAt(this.#clock, this.#ctx.currentTime, stepSeconds(tape.bpm));
		const where = placed(position, loopSteps(tape), this.shelf.snap);
		if (!where) return null;
		if (track.notes.length >= LIMITS.notes) {
			this.say('That module is full. Clear some of it to record more.');
			return null;
		}
		const note: Note = [where.at, pitch, length, hundredth(loud)];
		this.#heard.set(note, where.pass);
		this.#put(
			withTrack(tape, track.id, (t) => withNote(t, note)),
			false
		);
		return { note, position, pass: where.pass };
	}

	/** One hit of a drum, a pad or a string. */
	hit(id: string, pitch: number, steps = 1, loud = 0.85) {
		const track = this.track(id);
		if (!track) return;
		const sound = this.sound();
		this.armed = id;
		sound.play(track, pitch, this.#ctx!.currentTime, steps * stepSeconds(this.tape.bpm), loud);
		this.#stamp(track, pitch, steps, loud);
	}

	/** A key held down. Returns the way to let it go, which gives a recorded note its length. */
	press(id: string, pitch: number, loud = 0.8): () => void {
		const track = this.track(id);
		if (!track) return () => {};
		const sound = this.sound();
		this.armed = id;
		const voice = sound.play(track, pitch, this.#ctx!.currentTime, null, loud);
		const stamp = this.#stamp(track, pitch, 1, loud);
		let done = false;
		const release = () => {
			if (done) return;
			done = true;
			this.#held.delete(release);
			voice?.off();
			if (!stamp || !this.#ctx) return;
			const now = positionAt(this.#clock, this.#ctx.currentTime, stepSeconds(this.tape.bpm));
			const length = Math.min(loopSteps(this.tape), Math.max(0.5, quarter(now - stamp.position)));
			const longer: Note = [stamp.note[0], stamp.note[1], length, stamp.note[3]];
			this.#heard.set(longer, stamp.pass);
			this.#put(
				withTrack(this.tape, id, (t) => ({
					...t,
					notes: t.notes.map((note) => (note === stamp.note ? longer : note))
				})),
				false
			);
		};
		this.#held.add(release);
		return release;
	}

	/** The theremin under a finger. What it plays is written as one sweep when the finger lifts. */
	slide(id: string, across: number, up: number): Slide {
		const track = this.track(id);
		if (!track) return { move() {}, close() {} };
		const voice = this.sound().open(track, across, up);
		this.armed = id;
		let points: Point[] = [];
		let pass = 0;
		let firstAt = 0;
		let firstPosition = 0;
		let gap = 0.25;
		let last: [number, number] = [across, up];
		const add = (x: number, y: number, closing = false) => {
			if (!this.recording || !this.playing || !this.#ctx) return;
			const position = positionAt(this.#clock, this.#ctx.currentTime, stepSeconds(this.tape.bpm));
			const length = loopSteps(this.tape);
			if (!points.length) {
				const where = placed(position, length, 0.25);
				if (!where) return;
				points = [[where.at, hundredth(x), hundredth(y)]];
				pass = where.pass;
				firstAt = where.at;
				firstPosition = position;
				return;
			}
			const at = quarter(firstAt + position - firstPosition);
			const before = points[points.length - 1][0];
			if (at >= length * 2 || (at - before < gap && !closing)) return;
			// A long sweep is thinned as it grows, so it keeps its whole shape in the points it may have.
			if (points.length >= LIMITS.points) {
				points = points.filter((_, i) => i % 2 === 0);
				gap *= 2;
			}
			points.push([Math.max(at, before), hundredth(x), hundredth(y)]);
		};
		add(across, up);
		return {
			move: (x, y) => {
				last = [x, y];
				voice.move(x, y);
				add(x, y);
			},
			close: () => {
				voice.close();
				add(last[0], last[1], true);
				if (points.length < 2) return;
				const sweep = points;
				this.#heard.set(sweep, pass);
				this.#put(
					withTrack(this.tape, id, (t) => ({
						...t,
						sweeps: [...(t.sweeps ?? []), sweep].slice(-LIMITS.sweeps)
					})),
					false
				);
			}
		};
	}

	/** A voice take's sound, for a module to audition or draw. */
	takeSound = (id: string | null | undefined) => (id ? (this.#takes.get(id) ?? null) : null);

	/**
	 * One pass of the loop from the microphone, after a bar's count-in. The
	 * sound stays in this browser. Pressed again while it runs, it stops.
	 */
	async take(id: string) {
		if (this.taking) {
			this.stop();
			return;
		}
		const track = this.track(id);
		if (!track || track.kind !== 'voice') return;
		if (!navigator.mediaDevices?.getUserMedia) {
			this.say('There is no microphone to use here.');
			return;
		}
		this.sound();
		const ctx = this.#ctx!;
		let stream: MediaStream;
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
			});
		} catch (error) {
			this.say(
				error instanceof DOMException && error.name === 'NotFoundError'
					? 'No microphone was found.'
					: 'The microphone is not open to this site. Your browser’s settings for it say whether it may be.'
			);
			return;
		}
		this.stop();
		this.mark();
		const source = ctx.createMediaStreamSource(stream);
		// The old way to read a microphone's samples, which every browser still has.
		const reader = ctx.createScriptProcessor(4096, 1, 1);
		const silent = ctx.createGain();
		const chunks: Float32Array[] = [];
		let began: number | null = null;
		silent.gain.value = 0;
		source.connect(reader);
		reader.connect(silent);
		silent.connect(ctx.destination);
		reader.onaudioprocess = (event) => {
			began ??= ctx.currentTime - 4096 / ctx.sampleRate;
			chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)));
		};
		this.taking = id;
		this.start(true);
		this.recording = true;
		const step = stepSeconds(this.tape.bpm);
		const from = this.#clock.anchorTime + STEPS * step;
		const seconds = loopSeconds(this.tape);
		await new Promise<void>((done) => {
			const timer = window.setInterval(() => {
				if (!this.playing || ctx.currentTime > from + seconds + 0.12) {
					clearInterval(timer);
					done();
				}
			}, 40);
		});
		reader.onaudioprocess = null;
		reader.disconnect();
		source.disconnect();
		silent.disconnect();
		for (const line of stream.getTracks()) line.stop();
		this.taking = null;
		this.stop();

		const rate = ctx.sampleRate;
		const all = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
		let at = 0;
		for (const chunk of chunks) {
			all.set(chunk, at);
			at += chunk.length;
		}
		const skip = Math.max(0, Math.round((from - (began ?? from)) * rate));
		const length = Math.min(Math.round(seconds * rate), all.length - skip);
		if (length < rate * 0.3) {
			this.say('That take was too short to keep.');
			return;
		}
		const samples = all.slice(skip, skip + length);
		// The ends are faded, so the take does not click as it comes round.
		const edge = Math.min(400, length >> 1);
		for (let i = 0; i < edge; i++) {
			samples[i] *= i / edge;
			samples[length - 1 - i] *= i / edge;
		}
		const sound = new AudioBuffer({ length, sampleRate: rate, numberOfChannels: 1 });
		sound.getChannelData(0).set(samples);
		const takeId = newId();
		this.#takes.set(takeId, sound);
		this.tune(id, { take: takeId, peaks: peaksOf(samples) }, false);
		const kept = await keepTake(takeId, { rate, samples });
		this.say(
			kept
				? 'That take is on the tape. Press Play to hear it.'
				: 'That take is on the tape until this page is closed: the browser would not keep it.'
		);
		void dropTakesBut(this.#wantedTakes());
	}

	/* ── Sending it somewhere ── */

	/** The open tape's address on this site, with the whole tape in it. */
	async link(): Promise<string> {
		return new URL(tapeHref(await packed(this.tape)), location.origin).href;
	}

	/** The tape as a sound file, going round a few times. */
	async file(): Promise<Blob> {
		this.drawing = true;
		try {
			return fileOf(await drawn(this.tape, (id) => this.#takes.get(id) ?? null, ROUNDS));
		} finally {
			this.drawing = false;
		}
	}

	/** Hand the tape to the site's player, which goes on playing it from room to room. */
	async toPlayer() {
		this.stop();
		const tape = this.tape;
		const file = await this.file();
		if (this.#playerUrl) URL.revokeObjectURL(this.#playerUrl);
		this.#playerUrl = URL.createObjectURL(file);
		player.play({
			uri: `create:${tape.id}:${tape.changed}`,
			did: '',
			rkey: '',
			title: tape.name,
			artist: 'A tape from Create',
			album: null,
			description: null,
			seconds: drawnSeconds(tape, ROUNDS),
			audio: this.#playerUrl,
			image: null,
			adult: false,
			tags: [],
			at: tape.changed,
			link: '/create/music',
			here: true
		});
	}
}

export const studio = new Studio();

// A new version of the site waits while the board is playing or a take is being recorded.
keepsWords(() => studio.playing || studio.taking !== null || studio.drawing);
