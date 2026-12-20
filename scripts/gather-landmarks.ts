#!/usr/bin/env node
/**
 * Gathers what the Landmarks rooms start from (docs/landmarks.md):
 *
 *   node scripts/gather-landmarks.ts [--only top-chicken|museum|bisk]
 *
 * Every read is public and signed out:
 *
 *   top-chicken  the announcement posts of @topchicken.bsky.social and,
 *                before 6 June 2026, of dave.9000ish.uk, read from their
 *                own PDSes (com.atproto.repo.listRecords); then each
 *                winner's label from the Top Chicken labeler
 *                (com.atproto.label.queryLabels)
 *   museum       Norvid's replies in his two art threads, found with
 *                Constellation's backlinks (constellation.microcosm.blue)
 *                and read from Bluesky's public AppView (getPosts)
 *   bisk         every record @buildthis.bisks.net keeps of its builds
 *                (net.bisks.buildthis.request), from its PDS
 *
 * Writes static/landmarks/top-chicken.json, museum.json and bisk.json, and
 * people.json: for each account the graph file (static/graph/simcluster.json)
 * knows, its pieces in the museum and its BiskBot builds, for the Directory. What is kept is
 * set out in src/lib/landmarks/: no post text but the bots' own and
 * Norvid's notes, no BiskBot briefs, nothing about accounts that ask apps
 * not to show them to signed-out visitors but their DID.
 *
 * Node 22.18 or later runs this file as it is (it strips the types).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { args, getJson, ROOT, writeJson } from './graph-analysis/lib.mjs';
import {
	BISK_COLLECTION,
	mergeBuilds,
	toBuild,
	type Asker,
	type BiskFile,
	type BiskRecord
} from '../src/lib/landmarks/bisk.ts';
import {
	artistBook,
	hangPieces,
	threadPost,
	type Artist,
	type MuseumFile,
	type Wing
} from '../src/lib/landmarks/museum.ts';
import { summarise } from '../src/lib/landmarks/people.ts';
import {
	mergeCrowns,
	parseCrown,
	type ChickenLabel,
	type PostRecord,
	type TopChickenFile
} from '../src/lib/landmarks/topChicken.ts';

const OUT = join(ROOT, 'static/landmarks');
const opts = args() as { only?: string };
const want = (name: string) => !opts.only || opts.only === name;

const TOP_CHICKEN = 'did:plc:bty3nc67lteylmmb7hvgxeu5'; // topchicken.bsky.social
const DAVE = 'did:plc:hovt6k22s64dq63jjmoyibk3'; // dave.9000ish.uk
const LABELER = 'did:plc:5l4rokpixckbqfvbsco756rl'; // topchicken-labeler.bsky.social
const NORVID = 'did:plc:mssgex5rqek4wc66wgvzztbc'; // norvid-studies.bsky.social
const WINGS = [
	{ n: 1 as const, root: `at://${NORVID}/app.bsky.feed.post/3mfrqrq2jdk2x` },
	{ n: 2 as const, root: `at://${NORVID}/app.bsky.feed.post/3mxendi6xuc2y` }
];
const BISK = 'did:plc:wlj4p2kazhifag6w4nanjnee'; // buildthis.bisks.net
const APPVIEW = 'https://public.api.bsky.app/xrpc/';
const CONSTELLATION = 'https://constellation.microcosm.blue';

type Json = Record<string, any>;

async function read(url: string | URL): Promise<Json> {
	const { status, body } = (await getJson(String(url))) as { status: number; body: Json };
	if (status !== 200) throw new Error(`${url} answered ${status}: ${JSON.stringify(body)}`);
	return body;
}

const url = (base: string, query: Record<string, string | string[] | undefined>) => {
	const u = new URL(base);
	for (const [key, value] of Object.entries(query)) {
		if (value === undefined) continue;
		for (const v of Array.isArray(value) ? value : [value]) u.searchParams.append(key, v);
	}
	return u;
};

/** An account's PDS and atproto services, from its DID document. */
async function service(did: string, id: string): Promise<string> {
	const doc = did.startsWith('did:web:')
		? await read(`https://${did.slice(8)}/.well-known/did.json`)
		: await read(`https://plc.directory/${did}`);
	const found = (doc.service as Json[] | undefined)?.find(
		(s) => s.id === id || s.id === `${did}${id}`
	);
	if (!found) throw new Error(`${did} names no ${id} service`);
	return String(found.serviceEndpoint).replace(/\/+$/, '');
}

/** Every record of one collection in an account's repository, newest first, back to `until` (an ISO time) if given. */
async function listAll(did: string, collection: string, until?: string): Promise<Json[]> {
	const pds = await service(did, '#atproto_pds');
	const out: Json[] = [];
	let cursor: string | undefined;
	for (;;) {
		const page = await read(
			url(`${pds}/xrpc/com.atproto.repo.listRecords`, {
				repo: did,
				collection,
				limit: '100',
				cursor
			})
		);
		const records = (page.records ?? []) as Json[];
		out.push(...records);
		cursor = page.cursor;
		const oldest = records.at(-1)?.value?.createdAt;
		if (!cursor || !records.length || (until && oldest && oldest < until)) break;
	}
	return out;
}

function readOld<T>(name: string): T | null {
	try {
		return JSON.parse(readFileSync(join(OUT, name), 'utf8')) as T;
	} catch {
		return null;
	}
}

// ——— Top Chicken ———

async function topChicken(): Promise<TopChickenFile> {
	const crownsOf = (records: Json[]) =>
		records.flatMap((r) => parseCrown(r.uri, r.value as PostRecord) ?? []);
	const old = readOld<TopChickenFile>('top-chicken.json');
	// dave's account announced the crown until the bot took over; those posts are read once.
	const handover = '2026-06-05T00:00:00Z';
	const before = old?.crowns.some((c) => c.post.includes(DAVE))
		? old.crowns.filter((c) => c.post.includes(DAVE))
		: crownsOf(await listAll(DAVE, 'app.bsky.feed.post', '2026-05-01T00:00:00Z')).filter(
				(c) => c.at < handover
			);
	const after = crownsOf(await listAll(TOP_CHICKEN, 'app.bsky.feed.post'));
	const crowns = mergeCrowns(before, after);
	console.log(`top chicken: ${before.length} crowns from dave, ${after.length} from the bot`);

	const labeler = await service(LABELER, '#atproto_labeler');
	const winners = [...new Set(crowns.map((c) => c.did))];
	const labels: Record<string, ChickenLabel> = {};
	const RANK: Record<string, number> = {
		'top-chicken': 3,
		'tiptop-chicken': 2,
		'top-chicken-alumni': 1
	};
	for (let i = 0; i < winners.length; i += 25) {
		let cursor: string | undefined;
		do {
			const page = await read(
				url(`${labeler}/xrpc/com.atproto.label.queryLabels`, {
					uriPatterns: winners.slice(i, i + 25),
					limit: '250',
					cursor
				})
			);
			for (const label of (page.labels ?? []) as Json[]) {
				if (label.src !== LABELER || label.neg || !(label.val in RANK)) continue;
				if (label.exp && Date.parse(label.exp) < Date.now()) continue;
				const held = labels[label.uri];
				if (!held || RANK[label.val] > RANK[held]) labels[label.uri] = label.val;
			}
			cursor = page.cursor;
		} while (cursor);
	}
	console.log(`top chicken: ${Object.keys(labels).length} of ${winners.length} winners labelled`);
	return {
		gathered: new Date().toISOString(),
		bot: TOP_CHICKEN,
		before: DAVE,
		labeler: LABELER,
		crowns,
		labels
	};
}

// ——— The museum ———

async function getPosts(uris: string[]): Promise<Json[]> {
	const out: Json[] = [];
	for (let i = 0; i < uris.length; i += 25) {
		const page = await read(
			url(`${APPVIEW}app.bsky.feed.getPosts`, { uris: uris.slice(i, i + 25) })
		);
		out.push(...((page.posts ?? []) as Json[]));
	}
	return out;
}

/** Norvid's replies in a thread: every post whose reply root is the thread's first post, by him. */
async function threadReplies(root: string): Promise<string[]> {
	const out: string[] = [];
	let cursor: string | undefined;
	do {
		const page = await read(
			url(`${CONSTELLATION}/links`, {
				target: root,
				collection: 'app.bsky.feed.post',
				path: '.reply.root.uri',
				limit: '100',
				cursor
			})
		);
		for (const link of (page.linking_records ?? []) as Json[])
			if (link.did === NORVID) out.push(`at://${link.did}/${link.collection}/${link.rkey}`);
		cursor = page.cursor ?? undefined;
	} while (cursor);
	return out;
}

async function museum(): Promise<MuseumFile> {
	const artists: Artist[] = [];
	const artistIndex = artistBook(artists);
	const wings: Wing[] = [];
	for (const { n, root } of WINGS) {
		const uris = await threadReplies(root);
		const posts = (await getPosts([root, ...uris])).map(threadPost);
		if (!posts.some((p) => p.uri === root))
			throw new Error(`the first post of wing ${n} did not load`);
		const pieces = hangPieces(root, posts, NORVID, artistIndex);
		console.log(`museum: wing ${n}, ${uris.length} replies by Norvid, ${pieces.length} pieces`);
		wings.push({ n, root: root.split('/').pop()!, pieces });
	}
	// A quote of a post the AppView would not show (deleted, or blocked) carries no author: ask for the
	// profile, which also says whether they ask not to be shown.
	const unnamed = artists.filter(([, handle]) => handle === '' || handle === 'handle.invalid');
	for (let i = 0; i < unnamed.length; i += 25) {
		const page = await read(
			url(`${APPVIEW}app.bsky.actor.getProfiles`, {
				actors: unnamed.slice(i, i + 25).map(([did]) => did)
			})
		);
		const found = new Map(((page.profiles ?? []) as Json[]).map((p) => [p.did, p]));
		for (const artist of unnamed.slice(i, i + 25)) {
			const profile = found.get(artist[0]);
			const hidden = (profile?.labels as Json[] | undefined)?.some(
				(l) => l.val === '!no-unauthenticated'
			);
			artist[1] = hidden ? null : (profile?.handle ?? artist[0]);
		}
	}
	console.log(`museum: ${unnamed.length} artists named from their profiles`);
	return { gathered: new Date().toISOString(), curator: NORVID, artists, wings };
}

// ——— BiskBot ———

async function bisk(): Promise<BiskFile> {
	const people: Asker[] = [];
	const index = new Map<string, number>();
	const person = ([did, handle]: Asker) => {
		const key = handle.includes('.') ? did : `${did} ${handle}`;
		let i = index.get(key);
		if (i === undefined) {
			i = people.push([did, handle]) - 1;
			index.set(key, i);
		}
		return i;
	};
	const records = (await listAll(BISK, BISK_COLLECTION)) as BiskRecord[];
	// Oldest first, so each asker's handle is the latest one they asked under.
	records.reverse();
	const builds = mergeBuilds(records.flatMap((r) => toBuild(r, person) ?? []));
	for (const r of records) {
		const did = r.value.requester?.did;
		const handle = r.value.requester?.handle;
		if (did && handle?.includes('.')) people[index.get(did)!][1] = handle;
	}
	console.log(
		`bisk: ${records.length} records, ${builds.filter((b) => b.s).length} shipped builds`
	);
	return { gathered: new Date().toISOString(), bot: BISK, people, builds };
}

// ——— Writing ———

const files: { mu?: MuseumFile; bb?: BiskFile } = {};
if (want('top-chicken')) writeJson(join(OUT, 'top-chicken.json'), await topChicken());
if (want('museum')) writeJson(join(OUT, 'museum.json'), (files.mu = await museum()));
if (want('bisk')) writeJson(join(OUT, 'bisk.json'), (files.bb = await bisk()));

const graph = JSON.parse(readFileSync(join(ROOT, 'static/graph/simcluster.json'), 'utf8')) as {
	nodes: { did: string }[];
};
const mu = files.mu ?? readOld<MuseumFile>('museum.json');
const bb = files.bb ?? readOld<BiskFile>('bisk.json');
if (mu && bb) {
	const people = summarise(new Set(graph.nodes.map((n) => n.did)), mu, bb);
	writeJson(join(OUT, 'people.json'), people);
	console.log(`people: ${Object.keys(people.accounts).length} accounts with something`);
}
