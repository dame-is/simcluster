import { describe, expect, it } from 'vitest';
import { distance, find, plain, wordsOf } from './overview.ts';

const entries = [
	{ label: 'Home' },
	{ label: 'Chat', words: 'talk messages' },
	{ label: 'Top Chicken', words: 'landmarks' },
	{ label: 'Whiteboard', words: 'draw notes' },
	{ label: 'Dark', words: 'appearance theme look night' },
	{ label: 'Monochrome', words: 'appearance palette colours one hue in four tones dark' },
	{ label: 'Zoë Åberg', words: 'in chat' }
];

const names = (query: string) => find(entries, query).map((entry) => entry.label);

describe('plain', () => {
	it('lowers the case and takes accents off', () => {
		expect(plain('Zoë ÅBERG')).toBe('zoe aberg');
	});
});

describe('wordsOf', () => {
	it('splits on any space and drops the empty ones', () => {
		expect(wordsOf('  top   chick ')).toEqual(['top', 'chick']);
		expect(wordsOf('   ')).toEqual([]);
	});
});

describe('distance', () => {
	it('is nothing at the start of the name, and more the further in', () => {
		expect(distance({ label: 'Top Chicken' }, ['top'])).toBe(0);
		expect(distance({ label: 'Top Chicken' }, ['chick'])).toBe(1);
		expect(distance({ label: 'Top Chicken' }, ['hick'])).toBe(2);
	});

	it('counts the other words as further than anything in the name', () => {
		expect(distance({ label: 'Chat', words: 'talk' }, ['talk'])).toBe(3);
		expect(distance({ label: 'Chat', words: 'small talk' }, ['talk'])).toBe(4);
	});

	it('finds the other words only by how they begin', () => {
		expect(distance({ label: 'Directory', words: 'search for an account' }, ['sea'])).toBe(3);
		expect(distance({ label: 'Directory', words: 'search for an account' }, ['ch'])).toBeNull();
	});

	it('takes the nearer of the name and the other words', () => {
		expect(distance({ label: 'Top Chicken', words: 'chicken' }, ['chick'])).toBe(1);
	});

	it('finds nothing when a word is in neither', () => {
		expect(distance({ label: 'Chat', words: 'talk' }, ['forum'])).toBeNull();
		expect(distance({ label: 'Chat' }, ['chat', 'forum'])).toBeNull();
	});
});

describe('find', () => {
	it('gives everything back, in order, when nothing is typed', () => {
		expect(names('')).toEqual(entries.map((entry) => entry.label));
		expect(names('   ')).toHaveLength(entries.length);
	});

	it('puts the start of a name first, then the start of a word in it, then anywhere in it, then the other words', () => {
		expect(names('ch')).toEqual(['Chat', 'Top Chicken', 'Monochrome', 'Zoë Åberg']);
	});

	it('puts a name before something that only answers to the word', () => {
		expect(names('dark')).toEqual(['Dark', 'Monochrome']);
	});

	it('wants every typed word', () => {
		expect(names('top chick')).toEqual(['Top Chicken']);
		expect(names('top chat')).toEqual([]);
	});

	it('does not mind case or accents', () => {
		expect(names('ZOE')).toEqual(['Zoë Åberg']);
		expect(names('åb')).toEqual(['Zoë Åberg']);
	});

	it('keeps the given order between things equally near', () => {
		expect(names('appearance')).toEqual(['Dark', 'Monochrome']);
		expect(names('o')[0]).toBe('Home');
	});
});
