/**
 * Keys pressed, as the site's shortcuts are written down and matched.
 *
 * A chord is one key with whatever was held with it, written the same way
 * whichever browser it came from: "Mod+K", "Shift+N", "?", "G". `Mod` is
 * the key a computer's own shortcuts are held with: ⌘ on a Mac, Ctrl
 * elsewhere, so a shortcut written once reads right on both. A binding is
 * one chord, or two pressed one after the other, with a space between: "G H"
 * is G and then H.
 *
 * Letters are written in capitals, and Shift is written when it was held. A
 * figure or a sign is written as the character the key made, without Shift,
 * since the character already says it: "?" whether the keyboard puts it
 * over / or somewhere else. A keyboard that writes another alphabet, or a
 * Mac's Option key, makes other characters for the letter keys, so for
 * those the letter printed on the key is taken instead.
 *
 * Pure, so it can be tested without a browser (src/lib/keys/keys.svelte.ts
 * keeps the choices and listens for keys).
 */

export type Platform = 'mac' | 'other';

/** One key and what was held with it: "Mod+K". */
export type Chord = string;
/** One chord, or two one after the other: "G H". */
export type Binding = string;

/** As much of a key press as matters here: the parts of a KeyboardEvent that say what was pressed. */
export type Press = {
	key: string;
	code: string;
	metaKey: boolean;
	ctrlKey: boolean;
	altKey: boolean;
	shiftKey: boolean;
};

/** Held keys, in the order a chord is written. */
const MODS = ['Mod', 'Ctrl', 'Meta', 'Alt', 'Shift'] as const;
type Mod = (typeof MODS)[number];

/** Keys that are only ever held, or say nothing about which key it was. */
const HELD = new Set([
	'Shift',
	'Control',
	'Alt',
	'AltGraph',
	'Meta',
	'OS',
	'Super',
	'Hyper',
	'Fn',
	'FnLock',
	'CapsLock',
	'NumLock',
	'ScrollLock',
	'Dead',
	'Process',
	'Unidentified',
	'Compose'
]);

/** Keys with names, which a chord may be. Older browsers' names for some are taken too. */
const NAMED = new Set([
	'Escape',
	'Enter',
	'Tab',
	'Space',
	'Backspace',
	'Delete',
	'Insert',
	'Home',
	'End',
	'PageUp',
	'PageDown',
	'ArrowUp',
	'ArrowDown',
	'ArrowLeft',
	'ArrowRight',
	...Array.from({ length: 12 }, (_, i) => `F${i + 1}`)
]);

const OLD_NAMES: Record<string, string> = {
	' ': 'Space',
	Spacebar: 'Space',
	Esc: 'Escape',
	Up: 'ArrowUp',
	Down: 'ArrowDown',
	Left: 'ArrowLeft',
	Right: 'ArrowRight',
	Del: 'Delete'
};

/** The platform a browser runs on, from its navigator, as far as shortcuts care. */
export function platformOf(nav: { platform?: string; userAgent?: string } | undefined): Platform {
	const text = `${nav?.platform ?? ''} ${nav?.userAgent ?? ''}`;
	return /Mac|iPhone|iPad|iPod/.test(text) ? 'mac' : 'other';
}

/**
 * The chord a key press makes, or null for a press of a held key alone
 * (Shift by itself, say) or one the browser cannot say anything about.
 */
export function chordOf(press: Press, platform: Platform): Chord | null {
	let key = OLD_NAMES[press.key] ?? press.key;
	if (!key || HELD.has(key)) return null;
	const letter = /^Key([A-Z])$/.exec(press.code)?.[1];
	const figure = /^Digit(\d)$/.exec(press.code)?.[1];
	let fromCode = false;
	if ([...key].length === 1) {
		if (/^[a-z]$/i.test(key)) key = key.toUpperCase();
		else if (press.altKey && (letter ?? figure)) {
			// Option on a Mac makes another character: the key is what is printed on it.
			key = (letter ?? figure)!;
			fromCode = true;
		} else if (letter && /^\p{L}$/u.test(key)) {
			// A letter from another alphabet: the Latin letter on the same key.
			key = letter;
			fromCode = true;
		}
	} else if (!NAMED.has(key)) {
		return null;
	}
	const mods: Mod[] = [];
	if (platform === 'mac') {
		if (press.metaKey) mods.push('Mod');
		if (press.ctrlKey) mods.push('Ctrl');
	} else {
		if (press.ctrlKey) mods.push('Mod');
		if (press.metaKey) mods.push('Meta');
	}
	if (press.altKey) mods.push('Alt');
	// A sign or a figure already says whether Shift was held; a letter or a named key does not.
	const sign = [...key].length === 1 && !/^[A-Z]$/.test(key) && !fromCode;
	if (press.shiftKey && !sign) mods.push('Shift');
	return [...mods, key].join('+');
}

/** A chord taken apart: what was held, and the key. */
export function partsOf(chord: Chord): { mods: string[]; key: string } {
	if (chord === '+') return { mods: [], key: '+' };
	if (chord.endsWith('++')) return { mods: chord.slice(0, -2).split('+'), key: '+' };
	const parts = chord.split('+');
	return { mods: parts.slice(0, -1), key: parts.at(-1) ?? '' };
}

/**
 * A chord as it is written, from text that may have been written another
 * way ("shift+n", "k", "Cmd+K"), or null if it is not one.
 */
export function chordFrom(text: string): Chord | null {
	if (typeof text !== 'string' || !text || /\s/.test(text)) return null;
	const { mods, key: raw } = partsOf(text);
	const held = new Set<Mod>();
	for (const mod of mods) {
		const name = MOD_NAMES[mod.toLowerCase()];
		if (!name || held.has(name)) return null;
		held.add(name);
	}
	let key = OLD_NAMES[raw] ?? raw;
	if ([...key].length === 1) {
		if (/^[a-z]$/i.test(key)) key = key.toUpperCase();
		else if (!(/^\d$/.test(key) && held.has('Alt'))) {
			// A sign says whether Shift was held already (a figure held with Alt is the one that does not).
			held.delete('Shift');
		}
	} else {
		const named = [...NAMED].find((name) => name.toLowerCase() === key.toLowerCase());
		if (!named) return null;
		key = named;
	}
	return [...MODS.filter((mod) => held.has(mod)), key].join('+');
}

const MOD_NAMES: Record<string, Mod> = {
	mod: 'Mod',
	ctrl: 'Ctrl',
	control: 'Ctrl',
	meta: 'Meta',
	cmd: 'Mod',
	command: 'Mod',
	alt: 'Alt',
	option: 'Alt',
	opt: 'Alt',
	shift: 'Shift'
};

/** A binding as it is written, from text, or null if it is not one: one chord, or two with a space between. */
export function bindingFrom(text: unknown): Binding | null {
	if (typeof text !== 'string' || text.length > 40) return null;
	const chords = text.trim().split(/ +/);
	if (!chords.length || chords.length > 2) return null;
	const out: Chord[] = [];
	for (const one of chords) {
		const chord = chordFrom(one);
		if (!chord) return null;
		out.push(chord);
	}
	return out.join(' ');
}

/** The chords in a binding, in the order they are pressed. */
export const chordsOf = (binding: Binding): Chord[] => binding.split(' ');

/** Whether a chord is held with ⌘, Ctrl or Alt, rather than being a key on its own (Shift does not count). */
export function held(chord: Chord): boolean {
	return partsOf(chord).mods.some((mod) => mod !== 'Shift');
}

/** A chord without Shift: how a page that reads only the letter sees it. */
export function withoutShift(chord: Chord): Chord {
	const { mods, key } = partsOf(chord);
	return [...mods.filter((mod) => mod !== 'Shift'), key].join('+');
}

/**
 * Why a binding cannot be a shortcut, or null when it can. Tab and Escape
 * belong to getting about (Tab from one thing to the next, Escape out of
 * whatever is open), and Enter and Space by themselves press whatever has
 * the focus.
 */
export function refusal(binding: Binding): string | null {
	const chords = chordsOf(binding);
	for (const chord of chords) {
		const { key } = partsOf(chord);
		if (key === 'Tab') return 'Tab moves from one thing to the next, so it can’t be a shortcut.';
		if (key === 'Escape') return 'Escape closes things, so it can’t be a shortcut.';
	}
	const [first] = chords;
	if (first === 'Enter' || first === 'Space') {
		return `${first} by itself presses whatever is picked, so it can’t start a shortcut.`;
	}
	return null;
}

/**
 * Whether two bindings would get in each other's way: the same keys, or
 * one the start of the other, so that pressing it could not say which was
 * meant. "G" and "G H" clash; "G H" and "G C" do not.
 */
export function clashes(a: Binding, b: Binding): boolean {
	const x = chordsOf(a);
	const y = chordsOf(b);
	for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return false;
	return true;
}

/* ── What each key is called ── */

const MAC_MODS: Record<string, string> = { Mod: '⌘', Meta: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧' };
const OTHER_MODS: Record<string, string> = {
	Mod: 'Ctrl',
	Ctrl: 'Ctrl',
	Meta: 'Win',
	Alt: 'Alt',
	Shift: 'Shift'
};

const KEY_NAMES: Record<string, string> = {
	ArrowUp: '↑',
	ArrowDown: '↓',
	ArrowLeft: '←',
	ArrowRight: '→',
	Escape: 'Esc',
	Enter: '↵',
	Space: 'Space',
	Backspace: '⌫',
	Delete: 'Del',
	Insert: 'Ins',
	PageUp: 'PgUp',
	PageDown: 'PgDn',
	'-': '−'
};

/** The caps a chord is drawn with, one for each key: ["⌘", "K"], or ["Ctrl", "K"]. */
export function capsOf(chord: Chord, platform: Platform): string[] {
	const { mods, key } = partsOf(chord);
	const names = platform === 'mac' ? MAC_MODS : OTHER_MODS;
	return [...mods.map((mod) => names[mod] ?? mod), KEY_NAMES[key] ?? key];
}

/** The keys a key is called by out loud, for a screen reader: "Shift", "Up arrow". */
const SPOKEN: Record<string, string> = {
	ArrowUp: 'Up arrow',
	ArrowDown: 'Down arrow',
	ArrowLeft: 'Left arrow',
	ArrowRight: 'Right arrow',
	'?': 'Question mark',
	'/': 'Slash',
	'.': 'Full stop',
	',': 'Comma',
	'+': 'Plus',
	'-': 'Minus',
	'=': 'Equals'
};

/**
 * A binding in a line of words: "⌘K" on a Mac and "Ctrl+K" elsewhere, with
 * "then" between the two chords of a sequence: "G then H".
 */
export function textOf(binding: Binding, platform: Platform): string {
	return chordsOf(binding)
		.map((chord) => capsOf(chord, platform).join(platform === 'mac' ? '' : '+'))
		.join(' then ');
}

/** A binding as a screen reader should say it: "Command K", "G then H". */
export function spokenOf(binding: Binding, platform: Platform): string {
	const mods: Record<string, string> =
		platform === 'mac'
			? { Mod: 'Command', Meta: 'Command', Ctrl: 'Control', Alt: 'Option', Shift: 'Shift' }
			: { Mod: 'Control', Ctrl: 'Control', Meta: 'Windows', Alt: 'Alt', Shift: 'Shift' };
	return chordsOf(binding)
		.map((chord) => {
			const { mods: held, key } = partsOf(chord);
			return [...held.map((mod) => mods[mod] ?? mod), SPOKEN[key] ?? key].join(' ');
		})
		.join(' then ');
}

/**
 * A binding as `aria-keyshortcuts` writes it ("Meta+K", "Shift+N"), or null
 * for a sequence, which that attribute has no way to say.
 */
export function ariaOf(binding: Binding, platform: Platform): string | null {
	const chords = chordsOf(binding);
	if (chords.length > 1) return null;
	const { mods, key } = partsOf(chords[0]);
	const names: Record<string, string> = {
		Mod: platform === 'mac' ? 'Meta' : 'Control',
		Ctrl: 'Control',
		Meta: 'Meta',
		Alt: 'Alt',
		Shift: 'Shift'
	};
	return [...mods.map((mod) => names[mod] ?? mod), key].join('+');
}

/* ── Which shortcut a press is for ── */

/** A shortcut that is on: what it does, and the keys for it. */
export type Bound = { id: string; binding: Binding };

/**
 * What a press does, given what was pressed just before it if that was the
 * start of a sequence: run a shortcut, wait for the next key (with the
 * shortcuts it could still be), or nothing. A press that does not go on
 * from what was waiting starts afresh, as if nothing had been.
 */
export function stepOf(
	bound: readonly Bound[],
	waiting: Chord | null,
	chord: Chord
): { run: string } | { wait: Bound[] } | null {
	if (waiting) {
		const done = bound.find((b) => b.binding === `${waiting} ${chord}`);
		if (done) return { run: done.id };
	}
	const single = bound.find((b) => b.binding === chord);
	if (single) return { run: single.id };
	const next = bound.filter(
		(b) => chordsOf(b.binding).length > 1 && chordsOf(b.binding)[0] === chord
	);
	return next.length ? { wait: next } : null;
}

/* ── The choices, as they are kept ── */

/**
 * Which shortcuts are on: all of them, only those held with ⌘, Ctrl or Alt
 * (so that no letter or sign by itself does anything, for someone who
 * speaks to their computer or whose hand rests on the keys), or none.
 */
export type Mode = 'all' | 'held' | 'off';
export const MODES: readonly Mode[] = ['all', 'held', 'off'];

export type KeyPrefs = {
	mode: Mode;
	/** Whether keys are named beside what they do, in the menus and the overview. */
	hints: boolean;
	/**
	 * The shortcuts whose keys were changed from the site's own, and what
	 * they are now: none at all is an empty list. A shortcut not here has the
	 * keys the site gives it, so a later copy of the site can give one new
	 * keys without undoing anyone's choice.
	 */
	bound: Record<string, Binding[]>;
};

/** How many bindings one shortcut may have. */
export const MOST = 3;

export const NO_PREFS: KeyPrefs = { mode: 'all', hints: true, bound: {} };

/**
 * The choices kept in a browser, as far as this copy of the site can read
 * them. Anything it does not understand reads as not chosen, so the site's
 * own keys apply: a shortcut it does not know, keys it cannot read, keys no
 * shortcut may have.
 */
export function keyPrefsOf(value: unknown, known: (id: string) => boolean): KeyPrefs {
	if (!value || typeof value !== 'object') return { ...NO_PREFS, bound: {} };
	const v = value as Record<string, unknown>;
	const bound: Record<string, Binding[]> = {};
	if (v.bound && typeof v.bound === 'object' && !Array.isArray(v.bound)) {
		for (const [id, list] of Object.entries(v.bound as Record<string, unknown>)) {
			if (!known(id) || !Array.isArray(list)) continue;
			const keep: Binding[] = [];
			for (const text of list) {
				const binding = bindingFrom(text);
				if (binding && !refusal(binding) && !keep.includes(binding)) keep.push(binding);
				if (keep.length === MOST) break;
			}
			bound[id] = keep;
		}
	}
	return {
		mode: MODES.includes(v.mode as Mode) ? (v.mode as Mode) : 'all',
		hints: typeof v.hints === 'boolean' ? v.hints : true,
		bound
	};
}

/**
 * Every shortcut that is on, and its keys. The shortcuts whose keys were
 * chosen come first and win: where one of the site's own keys clashes with
 * a chosen one, the site's is left out. That can happen when a later copy
 * of the site gives a shortcut keys someone had already taken for another.
 */
export function boundOf(
	defaults: readonly { id: string; keys: readonly Binding[] }[],
	bound: Readonly<Record<string, readonly Binding[]>>
): Bound[] {
	const chosen: Bound[] = [];
	for (const { id } of defaults) {
		for (const binding of bound[id] ?? []) chosen.push({ id, binding });
	}
	const out = [...chosen];
	for (const { id, keys } of defaults) {
		if (bound[id]) continue;
		for (const binding of keys) {
			if (!out.some((b) => clashes(b.binding, binding))) out.push({ id, binding });
		}
	}
	return out;
}
