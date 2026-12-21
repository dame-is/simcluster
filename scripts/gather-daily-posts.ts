#!/usr/bin/env node
/**
 * Gathers the day's posts for Post Poetry (docs/poetry.md):
 *
 *   node scripts/gather-daily-posts.ts
 *
 * Every winning post in the Top Chicken file (static/landmarks/top-chicken.json,
 * from scripts/gather-landmarks.ts) is read from Bluesky's public AppView,
 * signed out, and kept for the schedule if:
 *
 * - it is still there,
 * - it has MIN_WORDS words or more that can go on a tile
 *   (src/lib/poetry/words.ts), so that there is a poem's worth of words in it,
 * - its author does not ask apps not to show them to signed-out visitors
 *   (`!no-unauthenticated`), and
 * - neither it nor its author carries a label for adult or graphic content.
 *
 * Writes src/lib/poetry/daily.json. Only each post's address, the date it
 * was crowned and how many words it has are kept, never its text: the
 * room reads the post itself on the day, so a post deleted or labelled
 * since is passed over then.
 *
 * The schedule only grows. Posts already in it keep their places; new ones
 * are shuffled (by a seed made of their addresses, so a run gives the same
 * order each time) and put at the end. A post that no longer qualifies is
 * left where it is, and passed over on the day. So running this again
 * never changes the post of a day that has come up already.
 *
 * Node 22.18 or later runs this file as it is (it strips the types).
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPVIEW, getJson, ROOT, writeJson } from './graph-analysis/lib.mjs';
import { countWords, hash, seeded, shuffle } from '../src/lib/poetry/words.ts';
import {
	DAILY_START,
	MIN_WORDS,
	isUnfitLabel,
	type DailyFile,
	type DailyPost
} from '../src/lib/poetry/daily.ts';

const CHICKEN = join(ROOT, 'static/landmarks/top-chicken.json');
const OUT = join(ROOT, 'src/lib/poetry/daily.json');

type Label = { val: string };
type PostView = {
	uri: string;
	author: { did: string; labels?: Label[] };
	record: { text?: string };
	labels?: Label[];
};

const chicken = JSON.parse(readFileSync(CHICKEN, 'utf8')) as {
	crowns: { at: string; win: string | null }[];
};
const had: DailyFile = existsSync(OUT)
	? (JSON.parse(readFileSync(OUT, 'utf8')) as DailyFile)
	: { start: DAILY_START, minWords: MIN_WORDS, gathered: '', posts: [] };
const known = new Set(had.posts.map((p) => p.uri));

const wins = new Map<string, string>();
for (const crown of chicken.crowns) {
	if (crown.win && !known.has(crown.win) && !wins.has(crown.win)) wins.set(crown.win, crown.at);
}
console.log(`${wins.size} winning posts not yet looked at`);

const found: DailyPost[] = [];
const why = { gone: 0, short: 0, hidden: 0, labelled: 0 };
const uris = [...wins.keys()];
for (let i = 0; i < uris.length; i += 25) {
	const batch = uris.slice(i, i + 25);
	const query = batch.map((u) => `uris=${encodeURIComponent(u)}`).join('&');
	const res = await getJson(`${APPVIEW}app.bsky.feed.getPosts?${query}`);
	if (res.status !== 200) throw new Error(`getPosts said ${res.status}`);
	const views = new Map(((res.body?.posts ?? []) as PostView[]).map((p) => [p.uri, p]));
	for (const uri of batch) {
		const post = views.get(uri);
		if (!post) {
			why.gone++;
			continue;
		}
		const author = (post.author.labels ?? []).map((l) => l.val);
		const own = (post.labels ?? []).map((l) => l.val);
		if (author.includes('!no-unauthenticated')) {
			why.hidden++;
			continue;
		}
		if ([...author, ...own].some(isUnfitLabel)) {
			why.labelled++;
			continue;
		}
		const words = countWords(post.record.text ?? '');
		if (words < MIN_WORDS) {
			why.short++;
			continue;
		}
		found.push({ uri, crowned: wins.get(uri)!.slice(0, 10), words });
	}
}

const fresh = shuffle(found, seeded(hash(found.map((p) => p.uri).join(' '))));
const file: DailyFile = {
	start: had.start,
	minWords: MIN_WORDS,
	gathered: new Date().toISOString(),
	posts: [...had.posts, ...fresh]
};
writeJson(OUT, file);
console.log(
	`Kept ${found.length} (passed over: ${why.gone} gone, ${why.short} under ${MIN_WORDS} words, ` +
		`${why.hidden} from accounts that ask not to be shown signed out, ${why.labelled} labelled). ` +
		`The schedule has ${file.posts.length}.`
);
