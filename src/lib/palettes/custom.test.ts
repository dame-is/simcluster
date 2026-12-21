import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTES } from '../../../scripts/build-palettes.mjs';
import {
	CUSTOM,
	customCss,
	LIMITS,
	paletteOf,
	problems,
	reads,
	ROOM_INKS,
	SHADES,
	steady,
	type Palette
} from './custom.ts';

/** A palette with every ink at the same strength, in both shades. */
const even = (strength: { light: number; dark: number }): Palette => ({
	id: CUSTOM,
	name: 'Test',
	ground: { h: 85, c: 1 },
	inks: [263, 2, 88, 70].map((h) => ({ h, c: 0.2, ...strength })),
	rooms: [...ROOM_INKS],
	accent: 0,
	danger: 1,
	live: 0
});

/** Random numbers that come out the same every run, so a failure can be found again. */
function seeded(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

describe('problems', () => {
	const cases = (PALETTES as Palette[]).flatMap((p) => SHADES.map((shade) => ({ p, shade })));

	it.each(cases)("finds nothing in the site's own $p.id palette, in $shade", ({ p, shade }) => {
		expect(problems(p, shade)).toEqual([]);
	});

	it('finds the gap on light paper where neither white nor near-black reads on an ink', () => {
		const found = problems(even({ light: 4, dark: 7 }), 'light');
		expect(found).toContainEqual({ what: 'writing on an ink', ink: 0 });
		expect(found.every((p) => p.ink !== undefined)).toBe(true);
	});

	it("finds a room's name too faint on its tile, with weak inks on dark paper", () => {
		const found = problems(even({ light: 7, dark: 3 }), 'dark');
		expect(found.map((p) => p.what)).toContain("a room's name on its tile");
	});
});

describe('steady', () => {
	const riso = (PALETTES as Palette[])[0];

	it('leaves a palette that already reads as it was', () => {
		const { palette, moved, left } = steady(riso);
		expect(palette).toEqual(riso);
		expect(moved).toEqual([]);
		expect(left).toEqual([]);
	});

	it('leaves the palette it is handed alone', () => {
		const before = even({ light: 4, dark: 4.3 });
		const copy = structuredClone(before);
		steady(before);
		expect(before).toEqual(copy);
	});

	it('moves an ink out of the gap, and only as far as it has to', () => {
		const { palette, moved, left } = steady(even({ light: 4, dark: 7 }));
		expect(left).toEqual([]);
		expect(reads(palette)).toBe(true);
		for (const ink of palette.inks) {
			expect(ink.light).toBeGreaterThan(4);
			expect(ink.light).toBeLessThanOrEqual(4.3);
			expect(ink.dark).toBe(7);
		}
		expect(moved).toHaveLength(4);
		expect(moved.every((m) => m.shade === 'light' && m.from === 4)).toBe(true);
	});

	it('makes every palette paletteOf lets through read, in light and dark', () => {
		const random = seeded(20261221);
		const between = (lo: number, hi: number) => lo + random() * (hi - lo);
		const role = () => Math.floor(random() * 4);
		for (let n = 0; n < 150; n++) {
			const raw = {
				name: `Random ${n}`,
				ground: { h: between(0, 360), c: between(0, LIMITS.tint) },
				inks: Array.from({ length: 4 }, () => ({
					h: between(0, 360),
					c: between(0, LIMITS.chroma),
					light: between(3, 14),
					dark: between(3, 14)
				})),
				rooms: ROOM_INKS.map(role),
				accent: role(),
				danger: role(),
				live: role()
			};
			const palette = paletteOf(raw)!;
			const { palette: steadied, left } = steady(palette);
			expect(left, JSON.stringify(raw)).toEqual([]);
			expect(reads(steadied), JSON.stringify(raw)).toBe(true);
		}
	});
});

describe('paletteOf', () => {
	const good = {
		id: 'riso',
		name: '  Night market  ',
		ground: { h: 30, c: 1.5 },
		inks: [
			{ h: 10, c: 0.2, light: 5, dark: 6 },
			{ h: 120, c: 0.15, light: 4.6, dark: 7 },
			{ h: 200, c: 0.1, light: 3.2, dark: 9 },
			{ h: 300, c: 0.05, light: 11, dark: 12 }
		],
		rooms: [...ROOM_INKS].reverse(),
		accent: 2,
		danger: 3,
		live: 1
	};

	it('reads a palette, and always wears it as the custom one', () => {
		const palette = paletteOf(good)!;
		expect(palette.id).toBe(CUSTOM);
		expect(palette.name).toBe('Night market');
		expect(palette.inks).toEqual(good.inks);
		expect(palette.rooms).toEqual(good.rooms);
		expect([palette.accent, palette.danger, palette.live]).toEqual([2, 3, 1]);
		expect(palette.more).toBeUndefined();
	});

	it('brings numbers into range', () => {
		const palette = paletteOf({
			...good,
			ground: { h: -30, c: 99 },
			inks: good.inks.map((ink) => ({ ...ink, h: ink.h + 720, c: 2, light: 1, dark: 50 }))
		})!;
		expect(palette.ground).toEqual({ h: 330, c: LIMITS.tint });
		for (const [i, ink] of palette.inks.entries()) {
			expect(ink.h).toBe(good.inks[i].h);
			expect(ink.c).toBe(LIMITS.chroma);
			expect(ink.light).toBe(3);
			expect(ink.dark).toBe(21);
		}
	});

	it('refuses anything that is not a number where one belongs', () => {
		expect(paletteOf(null)).toBeNull();
		expect(paletteOf('riso')).toBeNull();
		expect(paletteOf({ ...good, ground: { h: '30', c: 1 } })).toBeNull();
		expect(paletteOf({ ...good, inks: good.inks.slice(0, 3) })).toBeNull();
		expect(
			paletteOf({ ...good, inks: [{ ...good.inks[0], h: '0; } body { display: none' }] })
		).toBeNull();
		expect(
			paletteOf({ ...good, inks: [...good.inks.slice(1), { h: NaN, c: 0, light: 4, dark: 4 }] })
		).toBeNull();
		expect(
			paletteOf({
				...good,
				inks: [...good.inks.slice(1), { h: Infinity, c: 0, light: 5, dark: 5 }]
			})
		).toBeNull();
	});

	it('gives rooms and roles the usual inks where they are missing or wrong', () => {
		const palette = paletteOf({ ...good, rooms: [1, 2], accent: 7, danger: -1, live: 1.5 })!;
		expect(palette.rooms).toEqual(ROOM_INKS);
		expect([palette.accent, palette.danger, palette.live]).toEqual([0, 1, 0]);
		const some = paletteOf({ ...good, rooms: ROOM_INKS.map((r, i) => (i === 0 ? 'chat' : r)) })!;
		expect(some.rooms).toEqual(ROOM_INKS);
	});

	it('keeps a name short, and gives one where there is none', () => {
		expect(paletteOf({ ...good, name: 'x'.repeat(200) })!.name).toHaveLength(LIMITS.name);
		expect(paletteOf({ ...good, name: '   ' })!.name).toBe('My palette');
		expect(paletteOf({ ...good, name: 42 })!.name).toBe('My palette');
	});
});

describe('customCss', () => {
	const palette = paletteOf({
		...even({ light: 5, dark: 6 }),
		name: "}</style><script>alert('hi')"
	})!;
	const css = customCss(palette);

	/** The tokens each block of a stylesheet sets, in order. */
	const names = (sheet: string) =>
		[...sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\{([^}]*)\}/g)].map(([, body]) =>
			[...body.matchAll(/([\w-]+):/g)].map(([, name]) => name)
		);

	it("sets every token the site's own palettes set, in light and in dark", () => {
		const shipped = names(readFileSync('src/palettes.css', 'utf8'));
		const own = names(css);
		expect(own).toHaveLength(2);
		for (const set of own) expect(set).toEqual(shipped[0]);
	});

	it('outweighs the first palette on <html>, and also works on a swatch', () => {
		expect(css).toContain(`:root[data-palette='custom'],\n[data-palette='custom'] {`);
		expect(css).toContain(
			`:root[data-palette='custom'][data-theme='dark'],\n[data-palette='custom'][data-theme='dark'] {`
		);
	});

	it('writes only colours and numbers, never the name', () => {
		expect(css).not.toContain('script');
		expect(css).not.toContain(palette.name);
		const values = [...css.matchAll(/:\s*([^;{}]+);/g)].map(([, value]) => value.trim());
		const allowed =
			/^(#[0-9a-f]{6}|rgba\([\d., ]+\)|\d+, \d+, \d+|[\d.]+%|[\d.]+px|var\(--bg-primary\)|[\d.]+|light|dark|(0 \d+px \d+px( \d+px)? rgba\([\d., ]+\)(, )?)+)$/;
		for (const value of values) expect(value).toMatch(allowed);
	});
});
