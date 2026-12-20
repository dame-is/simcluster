import { describe, expect, it } from 'vitest';
import { pieces } from './richtext.ts';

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
});
