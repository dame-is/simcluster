import { describe, expect, it } from 'vitest';
import saved from '../../../static/films/titles.json';
import { cleanTitle, namesUrl, readFile, readItems, readTitles, searchUrl } from './titles.ts';

/** An item as Wikidata gives it, cut down to what is read. */
const item = (title: string | null, ...ids: unknown[]) => ({
	labels: title === null ? {} : { en: { language: 'en', value: title } },
	claims: { P4947: ids.map((value) => ({ mainsnak: { datavalue: { value, type: 'string' } } })) }
});

describe('asking Wikidata', () => {
	it('searches for several numbers at once, from any page', () => {
		const url = new URL(searchUrl([93, 550]));
		expect(url.origin).toBe('https://www.wikidata.org');
		expect(url.searchParams.get('srsearch')).toBe('haswbstatement:P4947=93|P4947=550');
		expect(url.searchParams.get('origin')).toBe('*');
		expect(new URL(namesUrl(['Q1', 'Q2'])).searchParams.get('ids')).toBe('Q1|Q2');
	});

	it('reads the items it finds, and nothing that isn’t one', () => {
		const search = [{ title: 'Q190050' }, { title: 'Talk:Q1' }, { title: 5 }, null];
		expect(readItems({ query: { search } })).toEqual(['Q190050']);
		expect(readItems({ query: { search: [] } })).toEqual([]);
	});

	it('takes an error sent as an answer for the refusal it is', () => {
		expect(() => readItems({ error: { code: 'ratelimited' } })).toThrow();
		expect(() => readTitles({ error: { code: 'ratelimited' } }, [1])).toThrow();
		for (const body of ['busy', {}, { query: {} }, null]) expect(() => readItems(body)).toThrow();
		expect(() => readTitles({}, [1])).toThrow();
	});
});

describe('titles', () => {
	it('go by the number in the item, not by the order they come in', () => {
		const entities = { Q2: item('Fight Club', '550'), Q1: item('Anatomy of a Murder', '93') };
		expect([...readTitles({ entities }, [93, 550])]).toEqual([
			[550, 'Fight Club'],
			[93, 'Anatomy of a Murder']
		]);
	});

	it('are left out for a film two items claim, in whichever order and however many', () => {
		const one = item('The Film', '7');
		const other = item('The Film, Longer', '7');
		const nameless = item(null, '7');
		for (const items of [
			[one, other],
			[one, nameless],
			[nameless, one],
			[one, other, one]
		])
			expect(readTitles({ entities: { ...items } }, [7]).size).toBe(0);
	});

	it('stand when one item gives its number twice', () => {
		expect(readTitles({ entities: { Q1: item('The Film', '7', '7') } }, [7]).get(7)).toBe(
			'The Film'
		);
	});

	it('are only for films that were asked about, with a number that is one', () => {
		const entities = { Q1: item('Another', '8'), Q2: item('Odd', '7x', 7, null, '07') };
		expect(readTitles({ entities }, [7]).size).toBe(0);
	});

	it('take a name that is the same in every language when there is none in English', () => {
		const entities = { Q1: { ...item(null, '7'), labels: { mul: { value: 'Ran' } } } };
		expect(readTitles({ entities }, [7]).get(7)).toBe('Ran');
	});

	it('are one line, of a length to show, and turn nothing around them', () => {
		expect(cleanTitle('  A\n\tFilm \u202egnp ')).toBe('A Film gnp');
		expect(cleanTitle('x'.repeat(900))).toHaveLength(200);
		expect(cleanTitle(' \n ')).toBeNull();
		expect(cleanTitle(7)).toBeNull();
	});
});

describe('the saved list', () => {
	it('is read without whatever isn’t a title, and keeps that a film has none', () => {
		expect([...readFile({ titles: { 93: 'A', 7: null, x: 'B', 0: 'C', 8: 5 } })]).toEqual([
			[7, null],
			[93, 'A']
		]);
		expect(readFile(null).size).toBe(0);
	});

	it('is all titles or nulls, and says nothing about anyone', () => {
		expect(readFile(saved).size).toBe(Object.keys(saved.titles).length);
		expect(Object.keys(saved).sort()).toEqual(['gathered', 'titles']);
		expect(JSON.stringify(saved)).not.toContain('did:');
	});
});
