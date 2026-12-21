import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { profiles } from '#lib/directory/profiles.svelte.ts';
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

	it('with `handle`, names them by their handle, inside a link or out of one', () => {
		const bea = { id: 'did:plc:bea', name: 'Bea' };
		profiles.set(bea.id, { did: bea.id, handle: 'bea.test', displayName: 'Bea' });
		for (const peek of [true, false]) {
			const { body } = render(Byline, { props: { by: bea, at: 0, peek, handle: true } });
			expect(body).toContain('<strong>bea.test</strong>');
			expect(body).not.toContain('<strong>Bea</strong>');
		}
	});

	it('with `both`, puts the handle after the name, inside a link or out of one', () => {
		const cy = { id: 'did:plc:cy', name: 'Cy' };
		profiles.set(cy.id, { did: cy.id, handle: 'cy.test', displayName: 'Cy' });
		for (const peek of [true, false]) {
			const { body } = render(Byline, { props: { by: cy, at: 0, peek, both: true } });
			expect(body).toMatch(/<strong>Cy<\/strong>.*@cy\.test<\/span>.*<time/s);
		}
	});

	it('with `both`, says a handle once where it is the only name there is, and none that isn’t known', () => {
		const dee = { id: 'did:plc:dee', name: 'dee.test' };
		profiles.set(dee.id, { did: dee.id, handle: 'dee.test' });
		const { body } = render(Byline, { props: { by: dee, at: 0, both: true } });
		expect(body).toContain('<strong>dee.test</strong>');
		expect(body).not.toContain('@dee.test');
		const unknown = render(Byline, { props: { by: ada, at: 0, both: true } });
		expect(unknown.body).toContain('<strong>Ada</strong>');
		expect(unknown.body).not.toContain('@');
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
