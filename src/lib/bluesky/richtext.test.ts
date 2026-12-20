import { describe, expect, it } from 'vitest';
import {
	bytes,
	completeMention,
	detect,
	facets,
	graphemes,
	isValidDomain,
	MAX_BYTES,
	partialMention,
	prepare,
	runs,
	shorten,
	tidy,
	toShortUrl,
	type Span
} from './richtext.ts';

const kinds = (text: string) => detect(text).map((s) => [s.kind, text.slice(s.start, s.end)]);

describe('detect: mentions', () => {
	it('finds a handle at the start, after a space or after a bracket', () => {
		expect(kinds('@alice.bsky.social hi')).toEqual([['mention', '@alice.bsky.social']]);
		expect(kinds('hi @bob.example.com!')).toEqual([['mention', '@bob.example.com']]);
		expect(kinds('(cc @carol.test)')).toEqual([['mention', '@carol.test']]);
	});

	it('leaves out email addresses, bare words and made-up domains', () => {
		expect(kinds('mail me@alice.com')).toEqual([]);
		expect(kinds('@alice is here')).toEqual([]);
		expect(kinds('@alice.notarealtld')).toEqual([]);
	});

	it('does not take a full stop that ends the sentence', () => {
		const [span] = detect('thanks @dame.is.');
		expect(span).toMatchObject({ kind: 'mention', handle: 'dame.is' });
	});

	it('matches a handle whatever its case', () => {
		expect(kinds('hi @Alice.Bsky.Social')).toEqual([['mention', '@Alice.Bsky.Social']]);
	});
});

describe('detect: links', () => {
	it('finds addresses with and without a scheme', () => {
		const spans = detect('see https://example.com/a and simcluster.net/map');
		expect(spans).toMatchObject([
			{ kind: 'link', uri: 'https://example.com/a' },
			{ kind: 'link', uri: 'https://simcluster.net/map' }
		]);
	});

	it('needs a real top-level domain when there is no scheme', () => {
		expect(kinds('e.g. this, or node.notatld')).toEqual([]);
		expect(isValidDomain('example.social')).toBe(true);
		expect(isValidDomain('example')).toBe(false);
	});

	it('leaves a closing mark off the end', () => {
		expect(detect('go to https://example.com/a.')[0]).toMatchObject({
			uri: 'https://example.com/a'
		});
		expect(detect('(https://example.com/x)')[0]).toMatchObject({ uri: 'https://example.com/x' });
		expect(detect('https://en.wikipedia.org/wiki/Moth_(insect)')[0]).toMatchObject({
			uri: 'https://en.wikipedia.org/wiki/Moth_(insect)'
		});
	});

	it('does not link a quoted address, as Bluesky does not', () => {
		expect(kinds('"https://example.com"')).toEqual([]);
	});
});

describe('detect: tags', () => {
	it('finds hashtags, and drops the punctuation after them', () => {
		expect(detect('#hello world #moths!')).toMatchObject([
			{ kind: 'tag', tag: 'hello' },
			{ kind: 'tag', tag: 'moths' }
		]);
	});

	it('takes the full-width sign and any script', () => {
		expect(detect('＃タグ')).toMatchObject([{ kind: 'tag', tag: 'タグ' }]);
	});

	it('leaves numbers, keycaps and words run together alone', () => {
		expect(kinds('#123 #️⃣ a#b')).toEqual([]);
	});

	it('reads $TICKER as a tag, in capitals', () => {
		expect(detect('buying $aapl.')).toMatchObject([{ kind: 'tag', tag: '$AAPL' }]);
		expect(kinds('$5 off')).toEqual([]);
	});

	it('refuses a tag longer than 64 characters', () => {
		expect(detect(`#${'a'.repeat(65)}`)).toEqual([]);
		expect(detect(`#${'a'.repeat(64)}`)).toHaveLength(1);
	});
});

describe('graphemes and bytes', () => {
	it('counts what a reader sees as one character as one', () => {
		expect(graphemes('👍🏽')).toBe(1);
		expect(graphemes('🇳🇿')).toBe(1);
		expect(graphemes('e\u0301')).toBe(1);
		expect(graphemes('👨‍👩‍👧‍👦')).toBe(1);
		expect(bytes('👨‍👩‍👧‍👦')).toBe(25);
	});
});

describe('tidy', () => {
	it('cuts blank lines at the top, space at the end, and runs of blank lines', () => {
		expect(tidy('\n\n  hi\n\n\n\nthere  \n')).toBe('  hi\n\nthere');
		expect(tidy('a\n \n \n b')).toBe('a\n\n b');
	});
});

describe('shortening links', () => {
	it('writes an address the way Bluesky does', () => {
		expect(toShortUrl('https://www.example.com/')).toBe('www.example.com');
		expect(toShortUrl('https://example.com/short')).toBe('example.com/short');
		expect(toShortUrl('https://example.com/a/very/long/path')).toBe('example.com/a/very/long/...');
		expect(toShortUrl('example.com/a/very/long/path')).toBe('example.com/a/very/long/path');
	});

	it('moves the spans after a shortened link', () => {
		const text = 'see https://example.com/a/very/long/path #tag';
		const out = shorten(text, detect(text));
		expect(out.text).toBe('see example.com/a/very/long/... #tag');
		const [link, tag] = out.spans;
		expect(out.text.slice(link.start, link.end)).toBe('example.com/a/very/long/...');
		expect(link).toMatchObject({ uri: 'https://example.com/a/very/long/path' });
		expect(out.text.slice(tag.start, tag.end)).toBe('#tag');
	});
});

describe('prepare', () => {
	it('counts the post as it will be written', () => {
		const post = prepare(`look ${'https://example.com/' + 'x'.repeat(400)}`);
		expect(post.text).toBe('look example.com/xxxxxxxxxxxx...');
		expect(post.graphemes).toBe(32);
		expect(post.over).toBe(false);
	});

	it('is over at 301 characters, or past the bytes', () => {
		expect(prepare('a'.repeat(300)).over).toBe(false);
		expect(prepare('a'.repeat(301)).over).toBe(true);
		const family = '👨‍👩‍👧‍👦'.repeat(121);
		const post = prepare(family);
		expect(post.graphemes).toBe(121);
		expect(post.bytes).toBeGreaterThan(MAX_BYTES);
		expect(post.over).toBe(true);
	});
});

describe('facets', () => {
	it('counts offsets in UTF-8 bytes', () => {
		const text = '🦋 #moth @dame.is';
		const out = facets(text, detect(text), new Map([['dame.is', 'did:plc:abc']]));
		expect(out).toEqual([
			{
				index: { byteStart: 5, byteEnd: 10 },
				features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'moth' }]
			},
			{
				index: { byteStart: 11, byteEnd: 19 },
				features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:abc' }]
			}
		]);
		const encoded = new TextEncoder().encode(text);
		expect(new TextDecoder().decode(encoded.slice(5, 10))).toBe('#moth');
	});

	it('leaves a mention with no account as plain text', () => {
		const text = 'hi @nobody.example.com';
		expect(facets(text, detect(text), new Map())).toEqual([]);
	});

	it('looks handles up in lower case', () => {
		const text = '@Dame.Is';
		expect(facets(text, detect(text), new Map([['dame.is', 'did:plc:abc']]))).toHaveLength(1);
	});
});

describe('runs', () => {
	it('covers the whole text, marking the spans', () => {
		const text = 'a #b c';
		const out = runs(text, detect(text));
		expect(out.map((r) => r.text).join('')).toBe(text);
		expect(out.map((r) => r.span?.kind ?? null)).toEqual([null, 'tag', null]);
	});
});

describe('typing a mention', () => {
	it('knows the handle being typed', () => {
		expect(partialMention('hi @ali', 7)).toEqual({ start: 3, end: 7, query: 'ali' });
		expect(partialMention('@', 1)).toEqual({ start: 0, end: 1, query: '' });
		expect(partialMention('hi @ali there', 5)).toEqual({ start: 3, end: 7, query: 'ali' });
	});

	it('offers nothing in an email address, after a space, or in a link', () => {
		expect(partialMention('me@ali', 6)).toBeNull();
		expect(partialMention('hi @ali ', 8)).toBeNull();
		expect(partialMention('https://x.com/@ali', 18)).toBeNull();
	});

	it('puts the chosen handle in, with a space after it', () => {
		const partial = partialMention('hi @ali', 7)!;
		expect(completeMention('hi @ali', partial, 'alice.bsky.social')).toEqual({
			text: 'hi @alice.bsky.social ',
			caret: 22
		});
		const mid = partialMention('hi @ali there', 6)!;
		expect(completeMention('hi @ali there', mid, 'alice.bsky.social').text).toBe(
			'hi @alice.bsky.social there'
		);
	});
});

describe('overlap', () => {
	it('never returns spans that overlap', () => {
		const text = 'x @a.com/#b https://c.com/@d.com #e $F';
		const spans: Span[] = detect(text);
		for (let i = 1; i < spans.length; i++) {
			expect(spans[i].start).toBeGreaterThanOrEqual(spans[i - 1].end);
		}
	});
});
