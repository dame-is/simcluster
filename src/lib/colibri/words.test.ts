import { describe, expect, it } from 'vitest';
import { facetsFor, facetsOf, stretches, type ColibriFacet } from './words.ts';

const F = 'social.colibri.beta.richtext.facet';

/** A facet over the first `words` in `text`. */
function over(text: string, words: string, ...features: ColibriFacet['features']): ColibriFacet {
	const bytes = (s: string) => new TextEncoder().encode(s).length;
	const byteStart = bytes(text.slice(0, text.indexOf(words)));
	return {
		index: { byteStart, byteEnd: byteStart + bytes(words) },
		features
	};
}

describe('facetsOf', () => {
	it('keeps what is well made, and drops the rest', () => {
		const text = 'café 🌧';
		const good = over(text, 'café', { $type: `${F}#bold` });
		const read = facetsOf(
			[
				good,
				null,
				'no',
				{ index: { byteStart: 0, byteEnd: 4 }, features: [{ $type: `${F}#bold` }] }, // halfway through é
				{ index: { byteStart: 3, byteEnd: 3 }, features: [{ $type: `${F}#bold` }] },
				{ index: { byteStart: -1, byteEnd: 3 }, features: [{ $type: `${F}#bold` }] },
				{ index: { byteStart: 0, byteEnd: 99 }, features: [{ $type: `${F}#bold` }] },
				{ index: { byteStart: 0, byteEnd: 3 }, features: [] },
				{ index: { byteStart: 0, byteEnd: 3 }, features: [7, { uri: 'x' }] }
			],
			text
		);
		expect(read).toEqual([good]);
	});

	it('is none for a record that has none', () => {
		expect(facetsOf(undefined, 'hi')).toEqual([]);
		expect(facetsOf({}, 'hi')).toEqual([]);
	});
});

describe('stretches', () => {
	it('is the words as they are when nothing lies over them', () => {
		expect(stretches('hi', [])).toEqual([{ spoiler: false, pieces: [{ text: 'hi', styles: [] }] }]);
		expect(stretches('', [])).toEqual([]);
	});

	it('cuts where facets lie over each other, and gives a piece all of them', () => {
		const text = 'one two three';
		const cut = stretches(text, [
			over(text, 'one two', { $type: `${F}#bold` }),
			over(text, 'two three', { $type: `${F}#italic` })
		]);
		expect(cut).toEqual([
			{
				spoiler: false,
				pieces: [
					{ text: 'one ', styles: ['bold'] },
					{ text: 'two', styles: ['bold', 'italic'] },
					{ text: ' three', styles: ['italic'] }
				]
			}
		]);
	});

	it('keeps a spoiler apart, whatever else is in it', () => {
		const text = 'the butler did it, sorry';
		const cut = stretches(text, [
			over(text, 'butler did it', { $type: `${F}#spoiler` }),
			over(text, 'did', { $type: `${F}#bold` })
		]);
		expect(
			cut.map(({ spoiler, pieces }) => [spoiler, pieces.map((p) => p.text).join('|')])
		).toEqual([
			[false, 'the '],
			[true, 'butler |did| it'],
			[false, ', sorry']
		]);
	});

	it('links only to the web, and mentions only a DID', () => {
		const text = 'here there @ada @bo';
		const [{ pieces }] = stretches(text, [
			over(text, 'here', { $type: `${F}#link`, uri: 'https://example.com/a' }),
			over(text, 'there', { $type: `${F}#link`, uri: 'javascript:alert(1)' }),
			over(text, '@ada', { $type: `${F}#mention`, did: 'did:plc:ada' }),
			over(text, '@bo', { $type: `${F}#mention`, did: 'bo' })
		]);
		expect(pieces.filter((piece) => piece.href || piece.did)).toEqual([
			{ text: 'here', styles: [], href: 'https://example.com/a' },
			{ text: '@ada', styles: [], did: 'did:plc:ada' }
		]);
	});

	it('leaves as words what this site does not show', () => {
		const text = 'hi @everyone';
		const [{ pieces }] = stretches(text, [
			over(text, '@everyone', { $type: `${F}#role`, role: 'everyone' })
		]);
		expect(pieces.map((piece) => piece.text).join('')).toBe(text);
		expect(pieces.every((piece) => !piece.styles.length && !piece.href && !piece.did)).toBe(true);
	});
});

describe('facetsFor', () => {
	const members = new Map([['ada.example.com', 'did:plc:ada']]);

	it('marks links and members by their bytes, as Colibri names them', () => {
		const text = '🌧 @ada.example.com see https://example.com/a';
		expect(facetsFor(text, members)).toEqual([
			over(text, '@ada.example.com', { $type: `${F}#mention`, did: 'did:plc:ada' }),
			over(text, 'https://example.com/a', { $type: `${F}#link`, uri: 'https://example.com/a' })
		]);
	});

	it('leaves tags, and handles that are nobody’s here', () => {
		expect(facetsFor('#rain @bo.example.com', members)).toEqual([]);
	});

	it('reads back as it was written', () => {
		const text = 'ask @ada.example.com';
		expect(stretches(text, facetsOf(facetsFor(text, members), text))[0].pieces).toEqual([
			{ text: 'ask ', styles: [] },
			{ text: '@ada.example.com', styles: [], did: 'did:plc:ada' }
		]);
	});
});
