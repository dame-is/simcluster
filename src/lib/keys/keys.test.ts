import { describe, expect, it } from 'vitest';
import { ACTIONS, PAGE_KEYS, isAction } from './actions.ts';
import {
	ariaOf,
	bindingFrom,
	boundOf,
	capsOf,
	chordFrom,
	chordOf,
	clashes,
	held,
	keyPrefsOf,
	platformOf,
	refusal,
	spokenOf,
	stepOf,
	textOf,
	type Press
} from './keys.ts';

const press = (key: string, code = '', mods: Partial<Press> = {}): Press => ({
	key,
	code,
	metaKey: false,
	ctrlKey: false,
	altKey: false,
	shiftKey: false,
	...mods
});

describe('the chord a press makes', () => {
	it('writes letters in capitals, and Shift when it was held', () => {
		expect(chordOf(press('k', 'KeyK'), 'other')).toBe('K');
		expect(chordOf(press('K', 'KeyK', { shiftKey: true }), 'other')).toBe('Shift+K');
	});

	it('calls the key a computer holds for its own shortcuts Mod, on a Mac and elsewhere', () => {
		expect(chordOf(press('k', 'KeyK', { metaKey: true }), 'mac')).toBe('Mod+K');
		expect(chordOf(press('k', 'KeyK', { ctrlKey: true }), 'other')).toBe('Mod+K');
		expect(chordOf(press('k', 'KeyK', { ctrlKey: true }), 'mac')).toBe('Ctrl+K');
		expect(chordOf(press('k', 'KeyK', { metaKey: true }), 'other')).toBe('Meta+K');
	});

	it('writes a sign as the character, without the Shift it took', () => {
		expect(chordOf(press('?', 'Slash', { shiftKey: true }), 'other')).toBe('?');
		expect(chordOf(press('/', 'Slash'), 'other')).toBe('/');
		expect(chordOf(press('+', 'Equal', { shiftKey: true }), 'mac')).toBe('+');
	});

	it('takes the letter printed on the key for Option on a Mac and for another alphabet', () => {
		expect(chordOf(press('˚', 'KeyK', { altKey: true }), 'mac')).toBe('Alt+K');
		expect(chordOf(press('¡', 'Digit1', { altKey: true }), 'mac')).toBe('Alt+1');
		expect(chordOf(press('л', 'KeyK'), 'other')).toBe('K');
	});

	it('leaves an accented letter on a figure key as it is', () => {
		expect(chordOf(press('é', 'Digit2'), 'other')).toBe('é');
	});

	it('names the keys with names, Space included', () => {
		expect(chordOf(press(' ', 'Space'), 'other')).toBe('Space');
		expect(chordOf(press('ArrowUp', 'ArrowUp', { shiftKey: true }), 'other')).toBe('Shift+ArrowUp');
		expect(chordOf(press('Esc', 'Escape'), 'other')).toBe('Escape');
	});

	it('makes nothing of a held key by itself, or a key it cannot name', () => {
		expect(chordOf(press('Shift', 'ShiftLeft', { shiftKey: true }), 'other')).toBeNull();
		expect(chordOf(press('Meta', 'MetaLeft', { metaKey: true }), 'mac')).toBeNull();
		expect(chordOf(press('Dead', 'Quote'), 'other')).toBeNull();
		expect(chordOf(press('Process', 'KeyA'), 'other')).toBeNull();
		expect(chordOf(press('AudioVolumeUp', ''), 'other')).toBeNull();
	});
});

describe('bindings written down', () => {
	it('reads one chord, or two with a space between, in the order they are written', () => {
		expect(bindingFrom('mod+k')).toBe('Mod+K');
		expect(bindingFrom('shift+mod+k')).toBe('Mod+Shift+K');
		expect(bindingFrom('g h')).toBe('G H');
		expect(bindingFrom('Cmd+K')).toBe('Mod+K');
		expect(bindingFrom('?')).toBe('?');
		expect(bindingFrom('Shift+?')).toBe('?');
		expect(bindingFrom('Mod++')).toBe('Mod++');
		expect(bindingFrom('arrowup')).toBe('ArrowUp');
	});

	it('reads back every chord a press makes', () => {
		const presses: [Press, 'mac' | 'other'][] = [
			[press('K', 'KeyK', { shiftKey: true, metaKey: true }), 'mac'],
			[press('¡', 'Digit1', { altKey: true, shiftKey: true }), 'mac'],
			[press('+', 'Equal', { ctrlKey: true, shiftKey: true }), 'other'],
			[press('ArrowLeft', 'ArrowLeft', { altKey: true }), 'other'],
			[press(' ', 'Space', { ctrlKey: true }), 'other']
		];
		for (const [p, platform] of presses) {
			const chord = chordOf(p, platform)!;
			expect(chordFrom(chord), chord).toBe(chord);
		}
	});

	it('refuses what is not a binding', () => {
		for (const text of [
			'',
			'G H J',
			'Foo+K',
			'Shift+Shift+K',
			'Mod+',
			'F13',
			'Ctrl+Nope',
			42,
			null
		]) {
			expect(bindingFrom(text), String(text)).toBeNull();
		}
	});

	it('keeps Tab, Escape, and Enter or Space by themselves for what they already do', () => {
		expect(refusal('Tab')).not.toBeNull();
		expect(refusal('Shift+Tab')).not.toBeNull();
		expect(refusal('G Escape')).not.toBeNull();
		expect(refusal('Enter')).not.toBeNull();
		expect(refusal('Space')).not.toBeNull();
		expect(refusal('Mod+Enter')).toBeNull();
		expect(refusal('G Space')).toBeNull();
	});

	it('says which chords are held with a key of the computer’s own', () => {
		expect(held('Mod+K')).toBe(true);
		expect(held('Alt+1')).toBe(true);
		expect(held('Shift+N')).toBe(false);
		expect(held('?')).toBe(false);
	});
});

describe('what keys are called', () => {
	it('draws a cap for each key, as each platform names them', () => {
		expect(capsOf('Mod+Shift+K', 'mac')).toEqual(['⌘', '⇧', 'K']);
		expect(capsOf('Mod+Shift+K', 'other')).toEqual(['Ctrl', 'Shift', 'K']);
		expect(capsOf('ArrowUp', 'other')).toEqual(['↑']);
	});

	it('writes them in a line, with then between the two of a sequence', () => {
		expect(textOf('Mod+K', 'mac')).toBe('⌘K');
		expect(textOf('Mod+K', 'other')).toBe('Ctrl+K');
		expect(textOf('G H', 'other')).toBe('G then H');
	});

	it('says them for a screen reader, and for aria-keyshortcuts where it can', () => {
		expect(spokenOf('Mod+K', 'mac')).toBe('Command K');
		expect(spokenOf('?', 'other')).toBe('Question mark');
		expect(ariaOf('Mod+K', 'mac')).toBe('Meta+K');
		expect(ariaOf('Mod+K', 'other')).toBe('Control+K');
		expect(ariaOf('G H', 'other')).toBeNull();
	});

	it('tells a Mac from anything else', () => {
		expect(platformOf({ platform: 'MacIntel' })).toBe('mac');
		expect(platformOf({ platform: '', userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0)' })).toBe('mac');
		expect(platformOf({ platform: 'Win32' })).toBe('other');
		expect(platformOf(undefined)).toBe('other');
	});
});

describe('which shortcut a press is for', () => {
	const bound = [
		{ id: 'overview', binding: 'Mod+K' },
		{ id: 'home', binding: 'G H' },
		{ id: 'chat', binding: 'G C' },
		{ id: 'up', binding: 'U' }
	];

	it('runs a shortcut of one chord at once', () => {
		expect(stepOf(bound, null, 'U')).toEqual({ run: 'up' });
		expect(stepOf(bound, null, 'Mod+K')).toEqual({ run: 'overview' });
	});

	it('waits after the start of a sequence, with what it could still be', () => {
		expect(stepOf(bound, null, 'G')).toEqual({ wait: [bound[1], bound[2]] });
		expect(stepOf(bound, 'G', 'C')).toEqual({ run: 'chat' });
	});

	it('starts afresh when the next key does not go on from what was waiting', () => {
		expect(stepOf(bound, 'G', 'U')).toEqual({ run: 'up' });
		expect(stepOf(bound, 'G', 'X')).toBeNull();
	});

	it('finds clashes between the same keys, and between a chord and a sequence it starts', () => {
		expect(clashes('G', 'G H')).toBe(true);
		expect(clashes('G H', 'G H')).toBe(true);
		expect(clashes('G H', 'G C')).toBe(false);
		expect(clashes('N', 'Shift+N')).toBe(false);
	});

	it('lets chosen keys win over the site’s own where they clash', () => {
		const defaults = [
			{ id: 'post', keys: ['N'] },
			{ id: 'home', keys: ['G H'] }
		];
		expect(boundOf(defaults, { home: ['N'] })).toEqual([{ id: 'home', binding: 'N' }]);
		expect(boundOf(defaults, { post: [] })).toEqual([{ id: 'home', binding: 'G H' }]);
		expect(boundOf(defaults, {})).toEqual([
			{ id: 'post', binding: 'N' },
			{ id: 'home', binding: 'G H' }
		]);
	});
});

describe('the choices kept in a browser', () => {
	const known = (id: string) => ['post', 'home'].includes(id);

	it('reads nothing kept as the site’s own keys, all on, with hints', () => {
		expect(keyPrefsOf(null, known)).toEqual({ mode: 'all', hints: true, bound: {} });
		expect(keyPrefsOf('junk', known)).toEqual({ mode: 'all', hints: true, bound: {} });
	});

	it('keeps what it understands, and reads the rest as not chosen', () => {
		const prefs = keyPrefsOf(
			{
				mode: 'held',
				hints: false,
				bound: {
					post: ['shift+n', 'Shift+N', 'Tab', 'nonsense', 'G P'],
					home: [],
					gone: ['X']
				}
			},
			known
		);
		expect(prefs).toEqual({
			mode: 'held',
			hints: false,
			bound: { post: ['Shift+N', 'G P'], home: [] }
		});
	});

	it('keeps no more than three bindings for one shortcut', () => {
		const prefs = keyPrefsOf({ bound: { post: ['A', 'B', 'C', 'D'] } }, known);
		expect(prefs.bound.post).toEqual(['A', 'B', 'C']);
	});

	it('reads an unknown mode as all on', () => {
		expect(keyPrefsOf({ mode: 'loud' }, known).mode).toBe('all');
	});
});

describe('the site’s own shortcuts', () => {
	it('have names and keys that read, and ids of their own', () => {
		const ids = new Set<string>();
		for (const action of ACTIONS) {
			expect(ids.has(action.id), action.id).toBe(false);
			ids.add(action.id);
			expect(action.name.trim(), action.id).not.toBe('');
			for (const binding of action.keys) {
				expect(bindingFrom(binding), `${action.id}: ${binding}`).toBe(binding);
				expect(refusal(binding), `${action.id}: ${binding}`).toBeNull();
			}
			expect(isAction(action.id)).toBe(true);
		}
	});

	it('never clash with each other', () => {
		const all = ACTIONS.flatMap((action) =>
			action.keys.map((binding) => ({ id: action.id, binding }))
		);
		for (const a of all) {
			for (const b of all) {
				if (a !== b) expect(clashes(a.binding, b.binding), `${a.id} and ${b.id}`).toBe(false);
			}
		}
	});

	it('give every room and every page in the menus a way to go to it', () => {
		const paths = ACTIONS.filter((action) => action.group === 'go').map((action) => action.path);
		expect(paths).toContain('/');
		expect(paths).toContain('/chat');
		expect(paths).toContain('/tangled');
		expect(paths).toContain('/landmarks/museum');
		expect(paths).toContain('/settings');
	});

	it('leave the keys each page keeps for itself written as they are matched', () => {
		for (const page of PAGE_KEYS) {
			for (const chord of page.claims) expect(chordFrom(chord), `${page.id}: ${chord}`).toBe(chord);
			for (const line of page.keys) {
				for (const binding of line.keys) expect(bindingFrom(binding), binding).toBe(binding);
			}
		}
	});
});
