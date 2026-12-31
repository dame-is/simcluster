/**
 * What a film is called, from its number at TMDB. TMDB itself needs a key,
 * which a site with no server has nowhere to keep, so titles come from
 * Wikidata, which has the number for most films and asks for nothing.
 *
 * It takes two requests for up to fifty films: a search for the items that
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
export const MOST_AT_ONCE = 50;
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
		srlimit: String(MOST_AT_ONCE),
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

/** Wikidata answers a refusal with a 200 and an `error`. */
function answered(body: unknown): Record<string, unknown> {
	if (!isObject(body) || body.error) throw new Error('Wikidata refused.');
	return body;
}

export function readItems(body: unknown): string[] {
	const { query } = answered(body);
	const found = isObject(query) && Array.isArray(query.search) ? query.search : [];
	return found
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
 * left out, since nothing says which of them is right.
 */
export function readTitles(body: unknown, films: readonly number[]): Map<number, string> {
	const { entities } = answered(body);
	const asked = new Set(films);
	const out = new Map<number, string>();
	const claimed = new Set<number>();
	for (const item of isObject(entities) ? Object.values(entities) : []) {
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
