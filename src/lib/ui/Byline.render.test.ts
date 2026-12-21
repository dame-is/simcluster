import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Byline from './Byline.svelte';
import Disc from './Disc.svelte';

const ada = { id: 'did:plc:ada', name: 'Ada' };

describe('Byline', () => {
	it('makes the name a button that opens their card', () => {
		const { body } = render(Byline, { props: { by: ada, at: 0 } });
		expect(body).toMatch(
			/<button[^>]*aria-haspopup="dialog"[^>]*>\s*(<!--.*?-->)*\s*<strong>Ada<\/strong>/s
		);
		expect(body).toContain('type="button"');
	});

	it('leaves the name as words inside a link, where the press is the link’s', () => {
		const { body } = render(Byline, { props: { by: ada, at: 0, peek: false } });
		expect(body).not.toContain('<button');
		expect(body).toContain('<strong>Ada</strong>');
	});
});

describe('Disc', () => {
	it('is a plain disc unless asked to open a card', () => {
		const { body } = render(Disc, { props: { author: ada } });
		expect(body).not.toContain('<button');
		expect(body).toMatch(/<span[^>]*class="disc/);
	});

	it('beside a name that opens the card, opens it too, out of the keys’ way and said once', () => {
		const { body } = render(Disc, { props: { author: ada, peek: true } });
		const button = body.match(/<button[^>]*>/)?.[0] ?? '';
		expect(button).toContain('class="disc');
		expect(button).toContain('type="button"');
		expect(button).toContain('tabindex="-1"');
		expect(button).toContain('aria-hidden="true"');
	});
});
