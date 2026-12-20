import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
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
	});

	it('escapes what is written, so a post cannot add markup', () => {
		const { body } = render(RichText, { props: { text: '<img src=x onerror=alert(1)>' } });
		expect(body).not.toContain('<img');
		expect(words(body)).toBe('<img src=x onerror=alert(1)>');
	});
});
