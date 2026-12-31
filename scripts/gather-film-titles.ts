#!/usr/bin/env node
/**
 * Gathers the titles the listening room's shelf of films starts from
 * (docs/listening.md, "Films"):
 *
 *   node scripts/gather-film-titles.ts
 *
 * It reads which accounts in the saved graph (static/graph/simcluster.json)
 * keep a diary on Cinebluster, and which films are in them, the way the room
 * does. Then it asks Wikidata what each film is called, 25 at a time with a
 * pause between, since Wikidata turns away whoever asks too often. If it does,
 * what was found until then is written, and running this again goes on from
 * there. Every read is public and signed out.
 *
 * Writes static/films/titles.json: titles by the film's number at TMDB, in
 * order of the number, and nothing about who watched what. A film Wikidata
 * has no title for is kept as null, so that no visitor's browser asks about
 * it. Running it again keeps the titles there are and asks about every other
 * film, those included;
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
import { everyPage, reposWith } from '../src/lib/listening/read.ts';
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
/** How long one answer from Wikidata is waited for. */
const TIMEOUT_MS = 30_000;

const opts = args() as { all?: boolean };
const now = Date.now();
const graph = readJson(join(ROOT, 'static/graph/simcluster.json'), null) as {
	nodes: { did: string }[];
};
const cluster = new Set(graph.nodes.map((node) => node.did));

const statuses = new Map<string, Status>();
const viewings = new Map<string, Viewing>();
let missed = 0;
for (const kind of [CINE_FILM, CINE_LOG]) {
	for (const did of await reposWith(kind)) {
		if (!cluster.has(did)) continue;
		try {
			await everyPage(did, kind, (records) => {
				for (const { uri, value } of records) {
					const status = kind === CINE_FILM ? readStatus(uri, did, value, now) : null;
					const viewing = kind === CINE_LOG ? readViewing(uri, did, value, now) : null;
					if (status) statuses.set(uri, status);
					if (viewing) viewings.set(uri, viewing);
				}
			});
		} catch (error) {
			missed++;
			console.warn(`${did}: ${kind} couldn't be read (${error})`);
		}
	}
}

const films = shelve(statuses.values(), viewings.values()).map((row) => row.film);
const titles = readFile(readJson(OUT, null));
const wanted = opts.all ? films : films.filter((film) => !titles.get(film));
console.log(`${films.length} films, ${wanted.length} to ask about`);

async function ask(url: string): Promise<unknown> {
	const res = await fetch(url, {
		headers: { 'user-agent': 'simcluster.net film titles (https://simcluster.net)' },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
	return res.json();
}

for (let i = 0; i < wanted.length; i += MOST_AT_ONCE) {
	if (i) await sleep(PAUSE_MS);
	const some = wanted.slice(i, i + MOST_AT_ONCE);
	try {
		const items = readItems(await ask(searchUrl(some)));
		const found = items.length ? readTitles(await ask(namesUrl(items)), some) : new Map();
		for (const film of some) titles.set(film, found.get(film) ?? null);
	} catch (error) {
		console.warn(
			`${error}. ${wanted.length - i} films weren't asked about: run this again in a while.`
		);
		break;
	}
}

const file: TitlesFile = {
	gathered: new Date(now).toISOString().slice(0, 10),
	titles: Object.fromEntries([...titles].sort(([a], [b]) => a - b))
};
writeJson(OUT, file);
const without = films.filter((film) => !titles.get(film));
console.log(`${titles.size} films written; no title for ${without.join(', ') || 'no film'}`);
if (missed) console.log(`${missed} lists couldn't be read, so run it again`);
