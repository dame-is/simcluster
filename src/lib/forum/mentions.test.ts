import { describe, expect, it } from 'vitest';
import { membersByHandle, suggestMembers, usableHandle, type Mentionable } from './mentions.ts';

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
