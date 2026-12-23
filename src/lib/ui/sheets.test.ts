import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HERE, sheetsUnderSplash } from './sheets.ts';

/* The page's stylesheets go under the splash, so that it can be drawn before they are in. */

const page = (head: string) =>
	`<head>${head}\n</head><body><div id="splash"></div><script>count()</script>${HERE}<script>start()</script></body>`;

const A = '<link href="./_app/immutable/assets/a.css" rel="stylesheet">';
const B = '<link href="./_app/immutable/assets/b.css" rel="stylesheet">';
const CODE = '<link href="./_app/immutable/entry/start.js" rel="modulepreload">';

describe('the stylesheets', () => {
	it('go under the splash in their order, before what starts the site, and are asked for from the head', () => {
		const out = sheetsUnderSplash(page(`\n\t\t${CODE}\n\t\t${A}\n\t\t${B}`));
		const [head, body] = out.split('</head>');

		expect(head).not.toContain('stylesheet');
		expect(head).toContain(CODE);
		expect(head.match(/a\.css" rel="preload" as="style"/g)).toHaveLength(1);
		expect(head.match(/b\.css" rel="preload" as="style"/g)).toHaveLength(1);

		const order = ['splash', 'count()', A, B, 'start()'].map((part) => body.indexOf(part));
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(order[0]).toBeGreaterThan(-1);
		expect(body).not.toContain(HERE);
	});

	it('stay where they are in a page with nowhere to put them', () => {
		const html = `<head>${A}</head><body></body>`;
		expect(sheetsUnderSplash(html)).toBe(html);
	});

	it('have a place in every page, under the splash’s script and before the site', () => {
		const shell = readFileSync('src/app.html', 'utf8');
		const order = ['splash.test.ts', HERE, '%sveltekit.body%'].map((part) => shell.indexOf(part));
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(order[0]).toBeGreaterThan(-1);
	});
});
