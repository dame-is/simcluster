import { existsSync, readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import { SITE_NAME } from '#lib/site.ts';
import { drawIcon, ICONS, iconNamed, PAPER, type Icon } from './icons.ts';
import { manifest } from './manifest.ts';

/*
 * What makes the site installable, and what a phone shows for it once it
 * is: the manifest, and the icons drawn from the favicon when the site is
 * built. These draw every icon, as the build does, and look at the pixels
 * that each platform is particular about.
 */

function render(icon: Icon) {
	const image = new Resvg(drawIcon(icon), {
		fitTo: { mode: 'width', value: icon.size },
		font: { loadSystemFonts: false }
	}).render();
	const { width, height } = image;
	const px = image.pixels;
	const at = (x: number, y: number) => {
		const i = (y * width + x) * 4;
		return { r: px[i], g: px[i + 1], b: px[i + 2], a: px[i + 3] };
	};
	return { width, height, at };
}

const paper = {
	r: parseInt(PAPER.slice(1, 3), 16),
	g: parseInt(PAPER.slice(3, 5), 16),
	b: parseInt(PAPER.slice(5, 7), 16)
};
const isPaper = (p: { r: number; g: number; b: number; a: number }) =>
	p.a === 255 &&
	Math.abs(p.r - paper.r) < 3 &&
	Math.abs(p.g - paper.g) < 3 &&
	Math.abs(p.b - paper.b) < 3;

describe('the icons', () => {
	it('each draw at their size, with the mark on them', () => {
		for (const icon of ICONS) {
			const { width, height, at } = render(icon);
			expect([width, height], icon.file).toEqual([icon.size, icon.size]);
			const middle = at(icon.size >> 1, icon.size >> 1);
			// Something of the mark is drawn near the middle: not all paper, not all nothing.
			let marked = false;
			for (let d = -8; d <= 8 && !marked; d++) {
				const p = at((icon.size >> 1) + d, (icon.size >> 1) + d);
				marked = icon.kind === 'badge' ? p.a > 0 : !isPaper(p);
			}
			expect(marked || !isPaper(middle), icon.file).toBe(true);
		}
	});

	it('fill the square where iOS and Android would show a gap', () => {
		for (const icon of ICONS.filter((i) => i.kind !== 'badge')) {
			const { at } = render(icon);
			const last = icon.size - 1;
			for (const [x, y] of [
				[0, 0],
				[last, 0],
				[0, last],
				[last, last]
			]) {
				expect(isPaper(at(x, y)), `${icon.file} ${x},${y}`).toBe(true);
			}
		}
	});

	it('keep a maskable icon’s mark inside the circle Android keeps', () => {
		for (const icon of ICONS.filter((i) => i.kind === 'maskable')) {
			const { at } = render(icon);
			const c = icon.size / 2;
			const keep = icon.size * 0.4;
			for (let y = 0; y < icon.size; y += 2) {
				for (let x = 0; x < icon.size; x += 2) {
					if (Math.hypot(x + 0.5 - c, y + 0.5 - c) > keep) {
						expect(isPaper(at(x, y)), `${icon.file} ${x},${y}`).toBe(true);
					}
				}
			}
		}
	});

	it('draw the badge in white on nothing, as Android wants it', () => {
		const icon = iconNamed('badge-96.png')!;
		const { at } = render(icon);
		expect(at(0, 0).a).toBe(0);
		let drawn = 0;
		for (let y = 0; y < icon.size; y++) {
			for (let x = 0; x < icon.size; x++) {
				const p = at(x, y);
				if (p.a === 0) continue;
				drawn++;
				// Premultiplied or not, a white pixel has its colour equal to its own alpha or full.
				expect(Math.min(p.r, p.g, p.b), `${x},${y}`).toBeGreaterThanOrEqual(p.a - 2);
			}
		}
		expect(drawn).toBeGreaterThan(icon.size * 4);
	});

	it('leave the favicon’s dark colours out: an icon is drawn once, light', () => {
		for (const icon of ICONS) expect(drawIcon(icon)).not.toContain('@media');
	});
});

describe('the manifest', () => {
	const m = manifest();

	it('has what browsers ask for to offer the site as an app', () => {
		expect(m.name).toBeTruthy();
		expect(m.start_url).toBe('/');
		expect(m.scope).toBe('/');
		expect(m.display).toBe('standalone');
		const sizes = (purpose: string) =>
			m.icons.filter((i) => i.purpose === purpose).map((i) => i.sizes);
		expect(sizes('any')).toEqual(expect.arrayContaining(['192x192', '512x512']));
		expect(sizes('maskable')).toEqual(expect.arrayContaining(['192x192', '512x512']));
	});

	it('names only icons the site makes, and shortcuts to pages it has', () => {
		for (const icon of m.icons)
			expect(iconNamed(icon.src.replace('/icons/', '')), icon.src).toBeTruthy();
		for (const shortcut of m.shortcuts) {
			expect(existsSync(`src/routes${shortcut.url}/+page.svelte`), shortcut.url).toBe(true);
		}
	});

	it('is linked from every page, with the icon iOS uses', () => {
		const html = readFileSync('src/app.html', 'utf8');
		expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
		const apple = /<link rel="apple-touch-icon" href="\/icons\/([^"]+)"/.exec(html)?.[1];
		expect(iconNamed(apple ?? '')?.kind).toBe('apple');
	});

	it('is named as the site is, where the name is written out', () => {
		expect(m.name).toBe(SITE_NAME);
		expect(m.short_name).toBe(SITE_NAME);
		// src/app.html can't read src/lib/site.ts, so it says the name itself, twice.
		const html = readFileSync('src/app.html', 'utf8');
		expect(html).toContain(`<meta name="apple-mobile-web-app-title" content="${SITE_NAME}" />`);
		expect(html).toContain(`<span>${SITE_NAME} is loading</span>`);
	});
});
