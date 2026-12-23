import { describe, expect, it } from 'vitest';
import { reactionKey, tallies, toEmoji, whoReacted, type Reaction } from './reactions.ts';

describe('toEmoji', () => {
	it('takes one emoji of any kind', () => {
		for (const emoji of ['👍', '❤️', '🎉', '👍🏽', '🇳🇿', '1️⃣', '👩‍💻', '👨‍👩‍👧', '🏳️‍🌈']) {
			expect(toEmoji(emoji)).toBe(emoji);
		}
	});

	it('makes a text-style heart the emoji one, so both count together', () => {
		expect(toEmoji('\u2764')).toBe('\u2764\uFE0F');
		expect(toEmoji(' 👍 ')).toBe('👍');
	});

	it('refuses words, two emoji, and nothing', () => {
		for (const raw of ['', ' ', 'a', 'ok', '👍👍', '1', '#', '<b>', '👍a', null, undefined]) {
			expect(toEmoji(raw)).toBe(null);
		}
	});
});

const r = (by: string, emoji: string, at: number, subject = 'did:plc:a/1'): Reaction => ({
	id: `${by}/${at}`,
	on: 'message',
	subject,
	emoji,
	by,
	at
});

describe('tallies', () => {
	it('gathers each thing’s reactions by emoji, in the order each was first put on', () => {
		const got = tallies([
			r('did:plc:bo', '🎉', 3),
			r('did:plc:ada', '👍', 1),
			r('did:plc:cy', '👍', 4),
			r('did:plc:ada', '🎉', 2),
			r('did:plc:ada', '👍', 9, 'did:plc:a/2')
		]);
		expect(got.get(reactionKey('message', 'did:plc:a/1'))).toEqual([
			{ emoji: '👍', by: ['did:plc:ada', 'did:plc:cy'] },
			{ emoji: '🎉', by: ['did:plc:ada', 'did:plc:bo'] }
		]);
		expect(got.get(reactionKey('message', 'did:plc:a/2'))).toEqual([
			{ emoji: '👍', by: ['did:plc:ada'] }
		]);
	});

	it('counts a member once an emoji, and keeps things in different collections apart', () => {
		const got = tallies([
			r('did:plc:ada', '👍', 1),
			r('did:plc:ada', '👍', 2),
			{ ...r('did:plc:bo', '👍', 3), on: 'reply' }
		]);
		expect(got.get('message:did:plc:a/1')).toEqual([{ emoji: '👍', by: ['did:plc:ada'] }]);
		expect(got.get('reply:did:plc:a/1')).toEqual([{ emoji: '👍', by: ['did:plc:bo'] }]);
	});
});

describe('whoReacted', () => {
	const names: Record<string, string> = { a: 'Ada', b: 'Bo', c: 'Cy', d: 'Di', e: 'Ed' };
	const nameOf = (did: string) => names[did];

	it('names others first and you last', () => {
		expect(whoReacted(['me'], 'me', nameOf)).toBe('You');
		expect(whoReacted(['a'], 'me', nameOf)).toBe('Ada');
		expect(whoReacted(['me', 'a'], 'me', nameOf)).toBe('Ada and you');
		expect(whoReacted(['a', 'b', 'c'], 'me', nameOf)).toBe('Ada, Bo and Cy');
	});

	it('counts the rest past three names', () => {
		expect(whoReacted(['a', 'b', 'c', 'd'], 'me', nameOf)).toBe('Ada, Bo, Cy and one other');
		expect(whoReacted(['a', 'b', 'c', 'd', 'e'], null, nameOf)).toBe('Ada, Bo, Cy and 2 others');
		expect(whoReacted(['a', 'me', 'b', 'c'], 'me', nameOf)).toBe('Ada, Bo, one other and you');
	});

	it('counts someone hidden from the member without naming them', () => {
		const hiding = (did: string) => (did === 'b' ? null : names[did]);
		expect(whoReacted(['a', 'b'], 'me', hiding)).toBe('Ada and one other');
		expect(whoReacted(['b'], 'me', hiding)).toBe('one other');
		expect(whoReacted(['b', 'me'], 'me', hiding)).toBe('one other and you');
	});
});
