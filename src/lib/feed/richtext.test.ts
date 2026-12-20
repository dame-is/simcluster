import { describe, expect, it } from 'vitest';
import { detect, facetsFor, graphemes, segments, shortLink, webLink } from './richtext.ts';
import type { Facet } from './types.ts';

const bytes = (s: string) => new TextEncoder().encode(s).length;

/** A facet over the first `of` in `text`, found by byte. */
function over(text: string, of: string, feature: Facet['features'][number]): Facet {
	const index = text.indexOf(of);
	const byteStart = bytes(text.slice(0, index));
	return { index: { byteStart, byteEnd: byteStart + bytes(of) }, features: [feature] };
}

describe('segments', () => {
	it('leaves text without facets as it is', () => {
		expect(segments('hello', undefined)).toEqual([{ kind: 'text', text: 'hello' }]);
		expect(segments('', [])).toEqual([]);
	});

	it('cuts links, mentions and tags out by byte, after emoji and accents', () => {
		const text = '🌀 café @alice.test see example.com #atproto';
		const facets = [
			over(text, '@alice.test', { $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:a' }),
			over(text, 'example.com', {
				$type: 'app.bsky.richtext.facet#link',
				uri: 'https://example.com/'
			}),
			over(text, '#atproto', { $type: 'app.bsky.richtext.facet#tag', tag: 'atproto' })
		];
		expect(segments(text, facets)).toEqual([
			{ kind: 'text', text: '🌀 café ' },
			{ kind: 'mention', text: '@alice.test', did: 'did:plc:a' },
			{ kind: 'text', text: ' see ' },
			{ kind: 'link', text: 'example.com', url: 'https://example.com/' },
			{ kind: 'text', text: ' ' },
			{ kind: 'tag', text: '#atproto', tag: 'atproto' }
		]);
	});

	it('takes facets in order of where they start, whatever order they come in', () => {
		const text = 'a #one b #two';
		const one = over(text, '#one', { $type: 'app.bsky.richtext.facet#tag', tag: 'one' });
		const two = over(text, '#two', { $type: 'app.bsky.richtext.facet#tag', tag: 'two' });
		expect(segments(text, [two, one]).map((s) => s.kind)).toEqual(['text', 'tag', 'text', 'tag']);
	});

	it('leaves as text a facet that splits a character, runs past the end or overlaps another', () => {
		const text = '🌀🌀 hi';
		const split: Facet = {
			index: { byteStart: 1, byteEnd: 4 },
			features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'x' }]
		};
		const past: Facet = {
			index: { byteStart: 9, byteEnd: 40 },
			features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'x' }]
		};
		expect(segments(text, [split, past])).toEqual([{ kind: 'text', text }]);

		const two = 'abcdef';
		const first: Facet = {
			index: { byteStart: 0, byteEnd: 4 },
			features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'a' }]
		};
		const second: Facet = {
			index: { byteStart: 2, byteEnd: 6 },
			features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'b' }]
		};
		expect(segments(two, [first, second])).toEqual([
			{ kind: 'tag', text: 'abcd', tag: 'a' },
			{ kind: 'text', text: 'ef' }
		]);
	});

	it('never makes a link of anything but a web address', () => {
		const text = 'click me';
		const facet = over(text, 'click', {
			$type: 'app.bsky.richtext.facet#link',
			uri: 'javascript:alert(1)'
		});
		expect(segments(text, [facet])).toEqual([{ kind: 'text', text }]);
		expect(webLink('javascript:alert(1)')).toBeNull();
		expect(webLink('data:text/html,hi')).toBeNull();
		expect(webLink('https://example.com')).toBe('https://example.com/');
	});
});

describe('detect', () => {
	it('finds links with a scheme, and trims what follows them', () => {
		const text = 'see https://example.com/a?b=c. And (https://x.test/y)';
		const found = detect(text).filter((f) => f.kind === 'link');
		expect(found.map((f) => f.kind === 'link' && f.url)).toEqual([
			'https://example.com/a?b=c',
			'https://x.test/y'
		]);
		const [first] = found;
		expect(new TextEncoder().encode(text).subarray(first.start, first.end)).toEqual(
			new TextEncoder().encode('https://example.com/a?b=c')
		);
	});

	it('does not take a word with a dot in it for a link', () => {
		expect(detect('read file.txt or e.g. this')).toEqual([]);
	});

	it('finds mentions by handle, and tags that are more than a number', () => {
		const text = 'hi @Alice.bsky.social, #first #1 #two!';
		expect(
			detect(text).map((f) => (f.kind === 'mention' ? f.handle : f.kind === 'tag' ? f.tag : f.url))
		).toEqual(['alice.bsky.social', 'first', 'two']);
	});

	it('counts bytes after emoji', () => {
		const text = '🌀 @a.test';
		const [mention] = detect(text);
		expect(mention).toMatchObject({ kind: 'mention', start: 5, end: 12 });
	});

	it('makes facets, and drops mentions whose handle was not found', () => {
		const found = detect('@a.test @b.test https://x.test');
		const facets = facetsFor(found, new Map([['a.test', 'did:plc:a']]));
		expect(facets.map((f) => f.features[0].$type)).toEqual([
			'app.bsky.richtext.facet#mention',
			'app.bsky.richtext.facet#link'
		]);
	});
});

describe('graphemes and links', () => {
	it('counts what a reader sees as one character', () => {
		expect(graphemes('abc')).toBe(3);
		expect(graphemes('👩‍👩‍👧')).toBe(1);
		expect(graphemes('café')).toBe(4);
	});

	it('writes a link short, without its scheme', () => {
		expect(shortLink('https://www.example.com/a')).toBe('example.com/a');
		expect(shortLink('https://example.com/a-very-long-path-that-goes-on-and-on', 20)).toBe(
			'example.com/a-very-…'
		);
	});
});
