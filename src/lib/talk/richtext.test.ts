import { describe, expect, it } from 'vitest';
import { facetPieces, pieces, type RichFacet } from './richtext.ts';

const members = new Map([
	['ada.example.com', 'did:plc:ada'],
	['bo.bsky.social', 'did:plc:bo']
]);

describe('pieces', () => {
	it('leaves text with nothing in it as one piece', () => {
		expect(pieces('Just words.', members)).toEqual([{ kind: 'text', text: 'Just words.' }]);
		expect(pieces('', members)).toEqual([]);
	});

	it('makes links of addresses, with or without https://', () => {
		expect(pieces('See https://example.org/a?b=1 and simcluster.net.', members)).toEqual([
			{ kind: 'text', text: 'See ' },
			{ kind: 'link', text: 'https://example.org/a?b=1', href: 'https://example.org/a?b=1' },
			{ kind: 'text', text: ' and ' },
			{ kind: 'link', text: 'simcluster.net', href: 'https://simcluster.net/' },
			{ kind: 'text', text: '.' }
		]);
	});

	it('does not make links of things that only look a little like addresses', () => {
		expect(pieces('e.g. this, or file.notatld', members)).toEqual([
			{ kind: 'text', text: 'e.g. this, or file.notatld' }
		]);
	});

	it('leaves a closing bracket or a full stop out of a link', () => {
		const got = pieces('(see example.com/page).', members);
		expect(got.find((p) => p.kind === 'link')).toEqual({
			kind: 'link',
			text: 'example.com/page',
			href: 'https://example.com/page'
		});
	});

	it('never makes a link that is not http or https', () => {
		const got = pieces('javascript:alert(1) data:text/html,hi ftp://example.com', members);
		expect(got.filter((p) => p.kind === 'link')).toEqual([]);
	});

	it('marks mentions of members, whatever their case, and keeps the words as written', () => {
		expect(pieces('Thanks @Ada.Example.com and @bo.bsky.social!', members)).toEqual([
			{ kind: 'text', text: 'Thanks ' },
			{ kind: 'mention', text: '@Ada.Example.com', did: 'did:plc:ada', handle: 'ada.example.com' },
			{ kind: 'text', text: ' and ' },
			{ kind: 'mention', text: '@bo.bsky.social', did: 'did:plc:bo', handle: 'bo.bsky.social' },
			{ kind: 'text', text: '!' }
		]);
	});

	it('leaves a mention of someone who is not a member as text', () => {
		expect(pieces('cc @someone.else.com', members)).toEqual([
			{ kind: 'text', text: 'cc @someone.else.com' }
		]);
	});

	it('does not read an email address as a mention', () => {
		expect(pieces('write to me@ada.example.com', members).some((p) => p.kind === 'mention')).toBe(
			false
		);
	});

	it('leaves hashtags as text', () => {
		expect(pieces('a #tag here', members)).toEqual([{ kind: 'text', text: 'a #tag here' }]);
	});

	it('keeps line breaks in the text around links and mentions', () => {
		const got = pieces('Hi @bo.bsky.social\n\nexample.com\nbye', members);
		expect(got.map((p) => p.text).join('')).toBe('Hi @bo.bsky.social\n\nexample.com\nbye');
		expect(got.map((p) => p.kind)).toEqual(['text', 'mention', 'text', 'link', 'text']);
	});

	it('reads @@ and a member’s handle as a call, where calls are taken', () => {
		expect(pieces('come @@Ada.example.com, now', members, { summons: true })).toEqual([
			{ kind: 'text', text: 'come ' },
			{
				kind: 'mention',
				text: '@@Ada.example.com',
				did: 'did:plc:ada',
				handle: 'ada.example.com',
				summon: true
			},
			{ kind: 'text', text: ', now' }
		]);
		expect(pieces('(@@bo.bsky.social) and @ada.example.com', members, { summons: true })).toEqual([
			{ kind: 'text', text: '(' },
			{
				kind: 'mention',
				text: '@@bo.bsky.social',
				did: 'did:plc:bo',
				handle: 'bo.bsky.social',
				summon: true
			},
			{ kind: 'text', text: ') and ' },
			{ kind: 'mention', text: '@ada.example.com', did: 'did:plc:ada', handle: 'ada.example.com' }
		]);
	});

	it('leaves a call as text where calls are not taken, or when it names no member', () => {
		expect(pieces('come @@ada.example.com', members)).toEqual([
			{ kind: 'text', text: 'come @@ada.example.com' }
		]);
		expect(pieces('come @@nobody.example.com', members, { summons: true })).toEqual([
			{ kind: 'text', text: 'come @@nobody.example.com' }
		]);
		expect(pieces('x@@ada.example.com', members, { summons: true })).toEqual([
			{ kind: 'text', text: 'x@@ada.example.com' }
		]);
	});

	it('keeps every character of a line with calls, links and mentions in it', () => {
		const text = '@@ada.example.com see example.com @bo.bsky.social @@@x.com';
		const got = pieces(text, members, { summons: true });
		expect(got.map((p) => p.text).join('')).toBe(text);
	});

	it('makes a spot of a link to a place on this site, and leaves other links as links', () => {
		const homes = ['https://simcluster.example.com'];
		const text = 'see simcluster.example.com/forum?thread=did:plc:bo/3lt and example.com/forum';
		const got = pieces(text, members, { homes });
		expect(got.map((p) => p.kind)).toEqual(['text', 'spot', 'text', 'link']);
		expect(got[1]).toMatchObject({
			text: 'simcluster.example.com/forum?thread=did:plc:bo/3lt',
			href: 'https://simcluster.example.com/forum?thread=did:plc:bo/3lt',
			spot: { room: { id: 'forum' }, what: { kind: 'thread', id: 'did:plc:bo/3lt' } }
		});
		expect(got.map((p) => p.text).join('')).toBe(text);
	});

	it('makes a spot of an address with a % that stands for nothing', () => {
		const homes = ['https://simcluster.example'];
		const got = pieces('See https://simcluster.example/directory/100% for more', members, {
			homes
		});
		expect(got.map((p) => p.kind)).toEqual(['text', 'spot', 'text']);
	});

	it('leaves a link to this site that is not a place as a link', () => {
		const homes = ['https://simcluster.example'];
		const got = pieces('https://simcluster.example/og/chat.png', members, { homes });
		expect(got.map((p) => p.kind)).toEqual(['link']);
	});
});

describe('facetPieces', () => {
	const bytes = (text: string) => new TextEncoder().encode(text).length;
	const link = (start: number, end: number, uri: string): RichFacet => ({
		index: { byteStart: start, byteEnd: end },
		features: [{ $type: 'app.bsky.richtext.facet#link', uri }]
	});

	it('marks what the facets say, where they say, counting in bytes', () => {
		const text = 'Café → example.com/a… and @kai.test';
		const from = bytes('Café → ');
		const to = from + bytes('example.com/a…');
		const at = text.indexOf('@kai.test');
		const mention: RichFacet = {
			index: { byteStart: bytes(text.slice(0, at)), byteEnd: bytes(text) },
			features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:kai' }]
		};
		expect(facetPieces(text, [mention, link(from, to, 'https://example.com/a/long')])).toEqual([
			{ kind: 'text', text: 'Café → ' },
			{ kind: 'link', text: 'example.com/a…', href: 'https://example.com/a/long' },
			{ kind: 'text', text: ' and ' },
			{ kind: 'mention', text: '@kai.test', did: 'did:plc:kai', handle: 'kai.test' }
		]);
	});

	it('leaves out facets that overlap, run past the end, split a character or aren’t http', () => {
		const text = 'é and more';
		expect(
			facetPieces(text, [
				link(0, 1, 'https://a.example/'),
				link(0, 2, 'javascript:alert(1)'),
				link(3, 6, 'https://b.example/'),
				link(4, 7, 'https://c.example/'),
				link(8, 99, 'https://d.example/')
			])
		).toEqual([
			{ kind: 'text', text: 'é ' },
			{ kind: 'link', text: 'and', href: 'https://b.example/' },
			{ kind: 'text', text: ' more' }
		]);
	});
});
