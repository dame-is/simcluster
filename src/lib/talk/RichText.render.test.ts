import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { group } from '#lib/atproto/group.svelte.ts';
import RichText from './RichText.svelte';

/** The words a reader would see, with the markup taken away and entities read. */
const words = (html: string) =>
	html
		.replace(/<!--.*?-->/gs, '')
		.replace(/<[^>]+>/g, '')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'");

describe('RichText', () => {
	afterEach(() => {
		group.members = null;
	});

	it('shows the words exactly as written: the paragraph keeps its spaces and line breaks', () => {
		group.members = [{ did: 'did:plc:ada', handle: 'ada.example.com', roles: ['member'] }];
		const text = 'Hi @ada.example.com,\n\nsee example.com/a?b=1&c=2 (and https://x.org).\n  Bye';
		const { body } = render(RichText, { props: { text } });
		expect(words(body)).toBe(text);
	});

	it('links addresses and members, and nothing else', () => {
		group.members = [{ did: 'did:plc:ada', handle: 'ada.example.com', roles: ['member'] }];
		const { body } = render(RichText, {
			props: { text: '@ada.example.com @stranger.example.com example.com #tag' }
		});
		expect(body.match(/<a /g)).toHaveLength(2);
		expect(body).toContain('href="https://bsky.app/profile/did:plc:ada"');
		expect(body).toContain('href="https://example.com/"');
		expect(body).toContain('rel="noopener noreferrer nofollow ugc"');
		// Somewhere else: a new tab, so the chat or the thread stays where it was.
		expect(body).toContain('target="_blank"');
	});

	it('makes a mention open the member’s card, and keeps it a link to their profile', () => {
		group.members = [{ did: 'did:plc:ada', handle: 'ada.example.com', roles: ['member'] }];
		const { body } = render(RichText, { props: { text: 'hi @ada.example.com' } });
		const mention = body.match(/<a [^>]*class="mention[^>]*>/)?.[0] ?? '';
		expect(mention).toContain('data-peek');
		expect(mention).toContain('aria-haspopup="dialog"');
		expect(mention).toContain('href="https://bsky.app/profile/did:plc:ada"');
	});

	it('marks a call to the chat only where calls are taken', () => {
		group.members = [{ did: 'did:plc:ada', handle: 'ada.example.com', roles: ['member'] }];
		const text = 'come @@ada.example.com';
		const chat = render(RichText, { props: { text, summons: true } }).body;
		expect(chat).toContain('data-summon');
		expect(words(chat)).toBe(text);
		const forum = render(RichText, { props: { text } }).body;
		expect(forum).not.toContain('<a ');
		expect(words(forum)).toBe(text);
	});

	it('escapes what is written, so a post cannot add markup', () => {
		const { body } = render(RichText, { props: { text: '<img src=x onerror=alert(1)>' } });
		expect(body).not.toContain('<img');
		expect(words(body)).toBe('<img src=x onerror=alert(1)>');
	});

	it('draws a link to a place on the site as that place, staying in the tab', () => {
		vi.stubGlobal('location', {
			origin: 'https://simcluster.example',
			href: 'https://simcluster.example/chat'
		});
		try {
			const { body } = render(RichText, {
				props: { text: 'over in https://simcluster.example/arcade/circle and https://example.org' }
			});
			expect(words(body)).toBe('over in ArcadePerfect circle and https://example.org');
			expect(body).toContain('aria-label="Arcade: Perfect circle"');
			expect(body).toContain('class="spot ');
			expect(body).toContain('href="https://simcluster.example/arcade/circle"');
			expect(body).toContain('--spot: var(--room-arcade)');
			// Only the link elsewhere opens in a new tab.
			expect(body.match(/target="_blank"/g)).toHaveLength(1);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
