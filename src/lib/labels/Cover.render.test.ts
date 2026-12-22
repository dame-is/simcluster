import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import PostEmbed from '#lib/feed/PostEmbed.svelte';
import { coverFor, type Viewer } from './labels.ts';

/** What the Feed draws in place of labelled pictures: the warning, and nothing of the pictures. */

const embed = {
	$type: 'app.bsky.embed.images#view' as const,
	images: [
		{
			thumb: 'https://cdn.example/thumb.jpg',
			fullsize: 'https://cdn.example/full.jpg',
			alt: 'What the picture shows'
		}
	]
};
const drawn = (viewer: Viewer) =>
	render(PostEmbed, {
		props: { embed, cover: coverFor(['sexual'], viewer, 'did:plc:kai') }
	}).body;

describe('a labelled picture in the Feed', () => {
	it('is covered, with nothing of it in the page and a button to show it', () => {
		const html = drawn({ did: 'did:plc:me', choices: null });
		expect(html).toContain('Suggestive');
		expect(html).toContain('Show</button>');
		expect(html).not.toContain('cdn.example');
		expect(html).not.toContain('What the picture shows');
	});

	it('has no button where it can’t be uncovered, and says why', () => {
		const off = drawn({ did: 'did:plc:me', choices: { adult: false, labels: {} } });
		expect(off).not.toContain('<button');
		expect(off).toContain('turned off in your Bluesky settings');
		const out = drawn({ did: null, choices: null });
		expect(out).not.toContain('<button');
		expect(out).toContain('signed out');
	});

	it('is there as any other is for someone who chose to see it', () => {
		const html = drawn({ did: 'did:plc:me', choices: { adult: true, labels: { sexual: 'show' } } });
		expect(html).toContain('https://cdn.example/thumb.jpg');
	});
});
