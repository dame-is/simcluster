import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTitles } from './titles.svelte.ts';

/** Which films Wikidata is asked about, and that it is left alone once it says no. */

const FILE = { gathered: '2026-12-30', titles: { 93: 'Anatomy of a Murder', 7: null } };
let asked: URL[] = [];
let answer: (url: URL) => unknown;

/** Wikidata, with an item for every film, called by its number. */
function wikidata(url: URL): unknown {
	const search = url.searchParams.get('srsearch');
	if (search)
		return {
			query: { search: [...search.matchAll(/=(\d+)/g)].map(([, id]) => ({ title: `Q${id}` })) }
		};
	const items = url.searchParams.get('ids')!.split('|');
	return {
		entities: Object.fromEntries(
			items.map((q) => [
				q,
				{
					labels: { en: { value: `Film ${q.slice(1)}` } },
					claims: { P4947: [{ mainsnak: { datavalue: { value: q.slice(1) } } }] }
				}
			])
		)
	};
}

beforeEach(() => {
	asked = [];
	answer = wikidata;
	vi.stubGlobal('fetch', async (address: string) => {
		if (address.endsWith('films/titles.json')) return Response.json(FILE);
		const url = new URL(address);
		asked.push(url);
		const body = answer(url);
		return body instanceof Response ? body : Response.json(body);
	});
});

afterEach(() => vi.unstubAllGlobals());

describe('titles for a visit', () => {
	it('come from the saved list without asking anyone', async () => {
		const titles = makeTitles();
		await titles.want([93, 7]);
		expect(titles.of(93)).toBe('Anatomy of a Murder');
		expect(titles.of(7)).toBeNull();
		expect(asked).toEqual([]);
	});

	it('are asked for when the list hasn’t the film, once', async () => {
		const titles = makeTitles();
		await Promise.all([titles.want([93, 550]), titles.want([550])]);
		await titles.want([550]);
		expect(titles.of(550)).toBe('Film 550');
		expect(asked).toHaveLength(2);
	});

	it('are asked for one lot after another, whoever asks', async () => {
		let open = 0;
		let most = 0;
		vi.stubGlobal('fetch', async (address: string) => {
			if (address.endsWith('films/titles.json')) return Response.json(FILE);
			most = Math.max(most, ++open);
			await new Promise((done) => setTimeout(done, 2));
			open--;
			return Response.json(wikidata(new URL(address)));
		});
		const titles = makeTitles();
		await titles.load();
		await Promise.all([titles.want([1000]), titles.want([1001]), titles.want([1002])]);
		await vi.waitFor(() => expect(titles.of(1002)).toBe('Film 1002'));
		expect(most).toBe(1);
	});

	it('are asked for eight at a time', async () => {
		const titles = makeTitles();
		await titles.want(Array.from({ length: 20 }, (_, i) => 1000 + i));
		const lots = asked.flatMap(
			(url) => url.searchParams.get('srsearch')?.match(/=\d+/g)?.length ?? []
		);
		expect(lots).toEqual([8, 8, 4]);
		expect(titles.of(1019)).toBe('Film 1019');
	});

	it.each([
		['turns it away', () => new Response('', { status: 429 })],
		['refuses inside an answer', () => ({ error: { code: 'ratelimited' } })],
		['refuses beside an empty list', () => ({ error: {}, query: { search: [] } })],
		['answers with nothing in it', () => ({})],
		[
			'can’t be reached',
			() => {
				throw new TypeError('fetch failed');
			}
		]
	])('stop being asked for once Wikidata %s', async (_, no) => {
		answer = no;
		const titles = makeTitles();
		await titles.want(Array.from({ length: 20 }, (_, i) => 1000 + i));
		await titles.want([2000]);
		expect(asked).toHaveLength(1);
		expect(titles.of(1000)).toBeNull();
		expect(titles.of(2000)).toBeNull();
	});

	it('stop being asked for when the items it found come back without names', async () => {
		answer = (url) => (url.searchParams.has('ids') ? { entities: {} } : wikidata(url));
		const titles = makeTitles();
		await titles.want(Array.from({ length: 20 }, (_, i) => 1000 + i));
		expect(asked).toHaveLength(2);
	});

	it('are asked for without the list, when it doesn’t load', async () => {
		vi.stubGlobal('fetch', async (address: string) => {
			if (address.endsWith('films/titles.json')) return new Response('', { status: 404 });
			return Response.json(wikidata(new URL(address)));
		});
		const titles = makeTitles();
		await titles.want([93]);
		expect(titles.of(93)).toBe('Film 93');
	});
});
