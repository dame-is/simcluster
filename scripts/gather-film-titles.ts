#!/usr/bin/env node
/**
 * Gathers the titles the listening room's shelf of films starts from
 * (docs/listening.md, "Films"):
 *
 *   node scripts/gather-film-titles.ts
 *
 * It reads which accounts in the saved graph (static/graph/simcluster.json)
 * keep a diary on Cinebluster, and which films are in them, the way the room
 * does. Then it asks Wikidata what each film is called, fifty at a time with
 * a pause between, since Wikidata turns away whoever asks too often. Every
 * read is public and signed out.
 *
 * Writes static/films/titles.json: titles by the film's number at TMDB, in
 * order of the number, and nothing about who watched what. A film Wikidata
 * has no title for is kept as null, so that no visitor's browser asks about
 * it. Running it again keeps the titles there are and asks about the rest;
 * `--all` asks about every film again. Wikidata's data is CC0.
 */

import { join } from 'node:path';
import {
	CINE_FILM,
	CINE_LOG,
	readStatus,
	readViewing,
	shelve,
	type Status,
	type Viewing
} from '../src/lib/listening/films.ts';
import { hostOf, listPage, reposWith } from '../src/lib/listening/read.ts';
import {
	MOST_AT_ONCE,
	namesUrl,
	readFile,
	readItems,
	readTitles,
	searchUrl,
	type TitlesFile
} from '../src/lib/listening/titles.ts';
import { args, readJson, ROOT, sleep, writeJson } from './graph-analysis/lib.mjs';

const OUT = join(ROOT, 'static/films/titles.json');
const PAUSE_MS = 5_000;

const opts = args() as { all?: boolean };
const now = Date.now();
const graph = readJson(join(ROOT, 'static/graph/simcluster.json'), null) as {
	nodes: { did: string }[];
};
const cluster = new Set(graph.nodes.map((node) => node.did));

const statuses: Status[] = [];
const viewings: Viewing[] = [];
let missed = 0;
for (const kind of [CINE_FILM, CINE_LOG]) {
	for (const did of await reposWith(kind)) {
		if (!cluster.has(did)) continue;
		try {
			const host = await hostOf(did);
			let cursor: string | undefined;
			for (let i = 0; i < 10; i++) {
				const page = await listPage(host, did, kind, cursor);
				for (const { uri, value } of page.records) {
					const status = kind === CINE_FILM ? readStatus(uri, did, value, now) : null;
					const viewing = kind === CINE_LOG ? readViewing(uri, did, value, now) : null;
					if (status) statuses.push(status);
					if (viewing) viewings.push(viewing);
				}
				cursor = page.cursor;
				if (!cursor) break;
			}
		} catch (error) {
			missed++;
			console.warn(`${did}: ${kind} couldn't be read (${error})`);
		}
	}
}

const films = shelve(statuses, viewings).map((row) => row.film);
const titles = opts.all ? new Map<number, string | null>() : readFile(readJson(OUT, null));
const wanted = films.filter((film) => !titles.get(film));
console.log(`${films.length} films, ${wanted.length} to ask about`);

async function ask(url: string): Promise<unknown> {
	const res = await fetch(url, {
		headers: { 'user-agent': 'simcluster.net film titles (https://simcluster.net)' }
	});
	if (!res.ok) throw new Error(`Wikidata answered ${res.status}. Try again in a while.`);
	return res.json();
}

for (let i = 0; i < wanted.length; i += MOST_AT_ONCE) {
	if (i) await sleep(PAUSE_MS);
	const some = wanted.slice(i, i + MOST_AT_ONCE);
	const items = readItems(await ask(searchUrl(some)));
	if (!items.length) continue;
	for (const [film, title] of readTitles(await ask(namesUrl(items)), some)) titles.set(film, title);
}

for (const film of films) if (!titles.has(film)) titles.set(film, null);

const file: TitlesFile = {
	gathered: new Date(now).toISOString().slice(0, 10),
	titles: Object.fromEntries([...titles].sort(([a], [b]) => a - b))
};
writeJson(OUT, file);
const without = films.filter((film) => !titles.get(film));
console.log(`${titles.size} films written; no title for ${without.join(', ') || 'no film'}`);
if (missed) console.log(`${missed} lists couldn't be read, so run it again`);
