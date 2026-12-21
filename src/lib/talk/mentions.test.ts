import { describe, expect, it } from 'vitest';
import {
	addressed,
	complete,
	membersByHandle,
	suggestMembers,
	typingAt,
	usableHandle,
	type Mentionable
} from './mentions.ts';

const people: Mentionable[] = [
	{ did: 'did:plc:ada', handle: 'ada.example.com', name: 'Ada Lovelace' },
	{ did: 'did:plc:bo', handle: 'bo.bsky.social', name: 'Bo' },
	{ did: 'did:plc:cy', handle: 'cyrus.bsky.social', name: 'Cy Twombly' },
	{ did: 'did:plc:me', handle: 'me.bsky.social', name: 'Me' },
	{ did: 'did:plc:lb', handle: 'lb.example.com', name: 'Lovely Bones' }
];
const handles = (list: Mentionable[]) => list.map((p) => p.handle);

describe('suggestMembers', () => {
	it('lists everyone but the writer for a bare @, people in the thread first, then by name', () => {
		const got = suggestMembers(people, '', { first: ['did:plc:cy'], exclude: 'did:plc:me' });
		expect(handles(got)).toEqual([
			'cyrus.bsky.social',
			'ada.example.com',
			'bo.bsky.social',
			'lb.example.com'
		]);
	});

	it('puts handles that start with what is typed before names that do', () => {
		// "lo" starts Lovely's name and a word of Ada's; no handle starts with it.
		expect(handles(suggestMembers(people, 'lo'))).toEqual(['ada.example.com', 'lb.example.com']);
		// "l" starts lb's handle, so it comes first.
		expect(handles(suggestMembers(people, 'l'))[0]).toBe('lb.example.com');
	});

	it('matches any word of a name, and the middle of a handle last', () => {
		expect(handles(suggestMembers(people, 'twom'))).toEqual(['cyrus.bsky.social']);
		expect(handles(suggestMembers(people, 'example'))).toEqual([
			'ada.example.com',
			'lb.example.com'
		]);
		expect(handles(suggestMembers(people, 'rus'))).toEqual(['cyrus.bsky.social']);
	});

	it('does not match one letter, or an ending most handles share, from the middle', () => {
		// "c" is in ".com" and ".social", which tell nobody apart: only Cy, whose handle starts with it.
		expect(handles(suggestMembers(people, 'c'))).toEqual(['cyrus.bsky.social']);
		expect(handles(suggestMembers(people, 'co'))).toEqual([]);
		expect(handles(suggestMembers(people, 'bsky'))).toEqual([]);
	});

	it('ignores case and a typed @', () => {
		// Bo by handle first, then Lovely Bones by a word of the name.
		expect(handles(suggestMembers(people, '@BO'))).toEqual(['bo.bsky.social', 'lb.example.com']);
	});

	it('lists nobody for what matches no one', () => {
		expect(suggestMembers(people, 'zz')).toEqual([]);
	});

	it('lists no more than asked', () => {
		expect(suggestMembers(people, '', { limit: 2 })).toHaveLength(2);
	});
});

describe('membersByHandle', () => {
	it('maps handles in lower case to DIDs, skipping members with no handle that can be written', () => {
		const map = membersByHandle([
			{ did: 'did:plc:ada', handle: 'Ada.Example.com' },
			{ did: 'did:plc:bo' },
			{ did: 'did:plc:cy', handle: 'handle.invalid' }
		]);
		expect([...map]).toEqual([['ada.example.com', 'did:plc:ada']]);
		expect(membersByHandle(null).size).toBe(0);
	});
});

describe('usableHandle', () => {
	it('takes a domain and refuses the rest', () => {
		expect(usableHandle('ada.example.com')).toBe(true);
		expect(usableHandle('handle.invalid')).toBe(false);
		expect(usableHandle('nodot')).toBe(false);
		expect(usableHandle('has space.com')).toBe(false);
		expect(usableHandle(undefined)).toBe(false);
	});
});

describe('typingAt', () => {
	it('finds a mention being typed, as the Bluesky composer does', () => {
		expect(typingAt('hi @ad', 6)).toEqual({ start: 3, end: 6, query: 'ad', summon: false });
		expect(typingAt('hi @', 4)).toEqual({ start: 3, end: 4, query: '', summon: false });
		expect(typingAt('me@ad', 5)).toBeNull();
	});

	it('finds a call to the chat only where calls are taken', () => {
		expect(typingAt('@@ad', 4)).toBeNull();
		expect(typingAt('@@ad', 4, true)).toEqual({ start: 0, end: 4, query: 'ad', summon: true });
		expect(typingAt('come @@', 7, true)).toEqual({ start: 5, end: 7, query: '', summon: true });
		expect(typingAt('(@@bo.b', 7, true)).toEqual({ start: 1, end: 7, query: 'bo.b', summon: true });
		expect(typingAt('x@@ad', 5, true)).toBeNull();
		expect(typingAt('@@@ad', 5, true)).toBeNull();
	});
});

describe('complete', () => {
	it('puts the handle in, with a space after it', () => {
		const typing = typingAt('hi @ad and', 6)!;
		expect(complete('hi @ad and', typing, 'ada.example.com')).toEqual({
			text: 'hi @ada.example.com and',
			caret: 19
		});
	});

	it('keeps both @ of a call', () => {
		const typing = typingAt('come @@ad', 9, true)!;
		expect(complete('come @@ad', typing, 'ada.example.com')).toEqual({
			text: 'come @@ada.example.com ',
			caret: 23
		});
	});
});

describe('addressed', () => {
	it('starts an empty draft with the mention and a space', () => {
		expect(addressed('', 'ada.example.com')).toBe('@ada.example.com ');
		expect(addressed('  \n', 'ada.example.com')).toBe('@ada.example.com ');
	});

	it('puts the mention in front of words already written', () => {
		expect(addressed('  me too', 'ada.example.com')).toBe('@ada.example.com me too');
	});

	it('leaves a draft that mentions them already as it is', () => {
		expect(addressed('thanks @Ada.example.com!', 'ada.example.com')).toBe(
			'thanks @Ada.example.com!'
		);
		expect(addressed('@ada.example.com ', 'ada.example.com')).toBe('@ada.example.com ');
	});

	it('swaps a lone mention for the new one', () => {
		expect(addressed('@bo.bsky.social ', 'ada.example.com')).toBe('@ada.example.com ');
	});

	it('keeps a mention that has words with it, and adds the new one', () => {
		expect(addressed('@bo.bsky.social yes', 'ada.example.com')).toBe(
			'@ada.example.com @bo.bsky.social yes'
		);
	});

	it('does not take a longer handle for theirs', () => {
		expect(addressed('hi @ada.example.com.au', 'ada.example.com')).toBe(
			'@ada.example.com hi @ada.example.com.au'
		);
	});
});
