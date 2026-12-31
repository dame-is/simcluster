/**
 * What a film is called, from its number at TMDB. TMDB itself needs a key,
 * which a site with no server has nowhere to keep, so titles come from
 * Wikidata, which has the number for most films and asks for nothing.
 *
 * It takes two requests for up to 25 films: a search for the items that
 * hold any of the numbers, then those items' names. The saved list in
 * static/films/titles.json is made this way too
 * (scripts/gather-film-titles.ts), so the site asks only about films that
 * aren't in it (titles.svelte.ts).
 *
 * Pure, so it can be tested without a browser. If films come to have public
 * records of their own on atproto, as books do, this is what they replace.
 */

import { isObject } from '#lib/data/json.ts';

const API = 'https://www.wikidata.org/w/api.php';
/** Wikidata's property for a film's number at TMDB. */
const TMDB_ID = 'P4947';
/** The most items Wikidata names in one request. */
const MOST_ITEMS = 50;
/** The most films to ask about at once: half of that, since two items can hold one number, and both have to be seen. */
export const MOST_AT_ONCE = 25;
const LONGEST = 200;

/** The saved list: titles by TMDB number, and null for a film Wikidata had none for when it was asked. */
export type TitlesFile = { gathered: string; titles: Record<string, string | null> };

const address = (params: Record<string, string>) =>
	`${API}?${new URLSearchParams({ ...params, format: 'json', origin: '*' })}`;

/** Where to ask which items hold any of these numbers. */
export const searchUrl = (films: readonly number[]) =>
	address({
		action: 'query',
		list: 'search',
		srlimit: String(MOST_ITEMS),
		srprop: '',
		srsearch: `haswbstatement:${films.map((id) => `${TMDB_ID}=${id}`).join('|')}`
	});

/** Where to ask what those items are called. */
export const namesUrl = (items: readonly string[]) =>
	address({
		action: 'wbgetentities',
		ids: items.join('|'),
		props: 'labels|claims',
		languages: 'en|mul'
	});

/**
 * What Wikidata put in an answer under `key`. It sends a refusal as a 200 with
 * an `error`, and anything else without what was asked for is no answer
 * either: only a list that came back empty means there is nothing.
 */
function answered(body: unknown, key: string): unknown {
	if (!isObject(body) || body.error || !isObject(body[key])) throw new Error('Wikidata refused.');
	return body[key];
}

export function readItems(body: unknown): string[] {
	const query = answered(body, 'query') as Record<string, unknown>;
	if (!Array.isArray(query.search)) throw new Error('Wikidata refused.');
	return query.search
		.map((hit) => (isObject(hit) ? hit.title : null))
		.filter((title): title is string => typeof title === 'string' && /^Q\d+$/.test(title));
}

/** A title from outside, on one line, with nothing in it that turns the text around it. */
export function cleanTitle(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const line = value
		.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
		.replace(/[\s\p{Cc}]+/gu, ' ')
		.trim();
	return line ? line.slice(0, LONGEST) : null;
}

/**
 * The titles of the films asked about. One that two items lay claim to is
 * left out, since nothing says which of them is right. Items are always asked
 * for by name, so an answer with none in it is no answer.
 */
export function readTitles(body: unknown, films: readonly number[]): Map<number, string> {
	const entities = answered(body, 'entities') as Record<string, unknown>;
	if (!Object.keys(entities).length) throw new Error('Wikidata refused.');
	const asked = new Set(films);
	const out = new Map<number, string>();
	const claimed = new Set<number>();
	for (const item of Object.values(entities)) {
		if (!isObject(item) || !isObject(item.claims)) continue;
		const claims = item.claims[TMDB_ID];
		const ids = new Set(Array.isArray(claims) ? claims.map(numberIn) : []);
		const title = isObject(item.labels) ? (label(item.labels.en) ?? label(item.labels.mul)) : null;
		for (const id of ids) {
			if (id === null || !asked.has(id)) continue;
			if (claimed.has(id)) out.delete(id);
			else if (title) out.set(id, title);
			claimed.add(id);
		}
	}
	return out;
}

const label = (value: unknown) => (isObject(value) ? cleanTitle(value.value) : null);

/** The number in one claim: `mainsnak.datavalue.value`, digits in a string. */
function numberIn(claim: unknown): number | null {
	const snak = isObject(claim) ? claim.mainsnak : null;
	const data = isObject(snak) ? snak.datavalue : null;
	const value = isObject(data) ? data.value : null;
	return typeof value === 'string' && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : null;
}

/** The saved list as a map, without whatever in it isn't a title or a null. */
export function readFile(body: unknown): Map<number, string | null> {
	const titles = isObject(body) && isObject(body.titles) ? body.titles : {};
	const out = new Map<number, string | null>();
	for (const [id, value] of Object.entries(titles)) {
		const title = cleanTitle(value);
		if (/^[1-9]\d{0,14}$/.test(id) && (title || value === null)) out.set(Number(id), title);
	}
	return out;
}
