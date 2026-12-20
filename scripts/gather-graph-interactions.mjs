#!/usr/bin/env node
/**
 * Gathers the interaction layers for a graph file the Map room reads
 * (static/graph/<id>.json): how often each of its accounts replied to,
 * quoted, reposted and liked another one's posts over a recent window.
 *
 *   node scripts/gather-graph-interactions.mjs static/graph/simcluster.json \
 *     [--days 90] [--cache DIR]
 *
 * One read, public and signed out: each account's own records from its PDS
 * (com.atproto.repo.listRecords), newest first, back to the start of the
 * window:
 *
 *   app.bsky.feed.post    a reply counts for the account whose post it
 *                         answers (reply.parent), and a quote for the
 *                         account whose post it embeds
 *   app.bsky.feed.repost  the account whose post it reposts
 *   app.bsky.feed.like    the account whose post it likes
 *
 * Only actions on another account in the file are kept, and only as a count
 * per pair and kind: which posts is not kept, and nothing is written about
 * accounts outside the file. Actions on one's own posts are left out.
 *
 * The window ends when the first run started (kept in the cache folder's
 * meta.json), so an account read again later counts the same stretch. An
 * account with more than CAP records of one kind in the window is read only
 * as far back as the CAP-th, and the file says how far that reached.
 * An account whose PDS does not answer is listed as unread: what it did is
 * missing, what others did to it is not.
 *
 * Each account's counts go into the cache folder (.graph-cache/<id>/
 * interactions/, ignored by git) as they come in, so a stopped run picks up
 * where it stopped. Delete that folder to start a new window.
 *
 * Writes static/graph/<id>-interactions.json beside the graph file, which
 * is left as it was (the format is `InteractionFile` in
 * src/lib/map/networkInteractions.ts). It is a file of its own because it is
 * several times the size of the graph, and only the interaction layers read
 * it. Accounts are named by DID, so it still lines up with a graph file
 * rebuilt in another order.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { args, cacheDir, getJson, pool, readJson, writeJson } from './graph-analysis/lib.mjs';

const opts = args();
const path = opts._[0];
if (!path) {
	console.error('usage: node scripts/gather-graph-interactions.mjs static/graph/<id>.json');
	process.exit(1);
}
const sample = JSON.parse(readFileSync(path, 'utf8'));
const dids = sample.nodes.map((n) => n.did);
const at = new Map(dids.map((did, i) => [did, i]));
const DIR = join(cacheDir(opts, sample.id ?? 'sample'), 'interactions');

const meta = readJson(join(DIR, 'meta.json'), null) ?? {
	gathered: new Date().toISOString(),
	days: Number(opts.days ?? 90)
};
writeJson(join(DIR, 'meta.json'), meta);
const NOW = Date.parse(meta.gathered);
const CUTOFF = NOW - meta.days * 86_400_000;
/** Records of one kind read per account, at most: five hundred pages. Heavy likers pass ten thousand in the window. */
const CAP = 50_000;
const KINDS = ['reply', 'quote', 'repost', 'like'];
const COLLECTIONS = ['app.bsky.feed.post', 'app.bsky.feed.repost', 'app.bsky.feed.like'];

/** The account and collection an at:// URI names, where the account is in the file and the record is a post. */
function postBy(uri) {
	const m = /^at:\/\/([^/]+)\/([^/]+)\//.exec(typeof uri === 'string' ? uri : '');
	if (!m || m[2] !== 'app.bsky.feed.post') return undefined;
	return at.get(m[1]);
}

function quoted(embed) {
	const t = embed?.$type;
	if (t === 'app.bsky.embed.record') return embed.record?.uri;
	if (t === 'app.bsky.embed.recordWithMedia') return embed.record?.record?.uri;
	return undefined;
}

async function pdsOf(did) {
	const url = did.startsWith('did:web:')
		? `https://${decodeURIComponent(did.slice(8))}/.well-known/did.json`
		: `https://plc.directory/${did}`;
	const { status, body } = await getJson(url);
	if (status !== 200) return null;
	return (
		body?.service
			?.find((s) => String(s.id).endsWith('#atproto_pds'))
			?.serviceEndpoint?.replace(/\/$/, '') ?? null
	);
}

/** One account's counts: `n[kind][b]` is how many times it did that to `b`'s posts. */
async function readAccount(did) {
	const a = at.get(did);
	const pds = await pdsOf(did);
	if (!pds) return { error: 'no pds' };
	const n = Object.fromEntries(KINDS.map((k) => [k, {}]));
	const add = (kind, b) => {
		if (b === undefined || b === a) return;
		n[kind][b] = (n[kind][b] ?? 0) + 1;
	};
	const records = {};
	const short = {};
	for (const collection of COLLECTIONS) {
		let cursor;
		let read = 0;
		let oldest = null;
		for (;;) {
			const q = new URLSearchParams({ repo: did, collection, limit: '100' });
			if (cursor) q.set('cursor', cursor);
			const { status, body } = await getJson(`${pds}/xrpc/com.atproto.repo.listRecords?${q}`);
			if (status !== 200) return { error: `${collection}: ${status || body?.error}` };
			const recs = body?.records ?? [];
			let last = null;
			for (const { value } of recs) {
				const when = Date.parse(value?.createdAt ?? '');
				if (Number.isFinite(when)) last = when;
				if (!Number.isFinite(when) || when < CUTOFF || when > NOW) continue;
				read += 1;
				if (oldest === null || when < oldest) oldest = when;
				if (collection === 'app.bsky.feed.post') {
					add('reply', postBy(value.reply?.parent?.uri));
					add('quote', postBy(quoted(value.embed)));
				} else {
					add(collection === 'app.bsky.feed.like' ? 'like' : 'repost', postBy(value.subject?.uri));
				}
			}
			cursor = body?.cursor;
			if (!cursor || !recs.length || (last !== null && last < CUTOFF)) break;
			if (read >= CAP) {
				short[collection] = new Date(oldest).toISOString().slice(0, 10);
				break;
			}
		}
		records[collection] = read;
	}
	return { n, records, short };
}

const cachePath = (did) => join(DIR, `${did.replaceAll(':', '_')}.json`);
const todo = dids.filter((did) => {
	const got = readJson(cachePath(did), null);
	return !got || got.error;
});
console.log(
	`${todo.length} of ${dids.length} accounts to read; window ${new Date(CUTOFF).toISOString().slice(0, 10)} to ${meta.gathered.slice(0, 10)}`
);
const t0 = Date.now();
let done = 0;
await pool(todo, 12, async (did) => {
	let got;
	try {
		got = await readAccount(did);
	} catch (e) {
		got = { error: String(e?.message ?? e) };
	}
	writeJson(cachePath(did), got);
	if (++done % 25 === 0)
		console.log(`${done} of ${todo.length} in ${Math.round((Date.now() - t0) / 1000)}s`);
});

/* ── Write ── */

const cached = dids.map((did) => readJson(cachePath(did), { error: 'missing' }));
const unread = cached.flatMap((got, a) => (got.error ? [a] : []));
const out = {};
for (const kind of KINDS) {
	const to = cached.map((got) =>
		got.error
			? []
			: Object.keys(got.n[kind])
					.map(Number)
					.sort((x, y) => x - y)
	);
	out[kind] = { to, n: to.map((list, a) => list.map((b) => cached[a].n[kind][b])) };
}
const KIND_OF = {
	'app.bsky.feed.post': ['reply', 'quote'],
	'app.bsky.feed.repost': ['repost'],
	'app.bsky.feed.like': ['like']
};
const short = cached.flatMap((got, a) =>
	got.error
		? []
		: Object.entries(got.short ?? {}).flatMap(([collection, since]) =>
				KIND_OF[collection].map((kind) => ({ at: a, kind, since }))
			)
);
const total = (collection) =>
	cached.reduce((sum, got) => sum + (got.error ? 0 : (got.records?.[collection] ?? 0)), 0);
const kept = (kind) => out[kind].n.reduce((sum, list) => sum + list.reduce((s, x) => s + x, 0), 0);
const shortAccounts = new Set(short.map((s) => s.at)).size;
const fmt = (x) => x.toLocaleString('en-US');

const note =
	`${fmt(total('app.bsky.feed.post'))} posts, ${fmt(total('app.bsky.feed.repost'))} reposts and ${fmt(total('app.bsky.feed.like'))} likes made in the ${meta.days} days to ${meta.gathered.slice(0, 10)}, ` +
	`read from each account's own PDS with com.atproto.repo.listRecords, ${meta.gathered.slice(0, 19)}Z. ` +
	`Kept: ${fmt(kept('reply'))} replies, ${fmt(kept('quote'))} quotes, ${fmt(kept('repost'))} reposts and ${fmt(kept('like'))} likes on another account's post here, as a count for each pair; which posts is not kept. ` +
	(unread.length
		? `${unread.length} ${unread.length === 1 ? 'account' : 'accounts'} could not be read, so what they did is missing. `
		: '') +
	(shortAccounts
		? `${shortAccounts} ${shortAccounts === 1 ? 'account' : 'accounts'} made more than ${fmt(CAP)} records of one kind in the window; those were read back as far as the ${fmt(CAP)}th.`
		: '');
const target = path.replace(/\.json$/, '-interactions.json');
writeFileSync(
	target,
	`${JSON.stringify({
		id: sample.id,
		gathered: meta.gathered.slice(0, 10),
		days: meta.days,
		dids,
		...out,
		unread,
		short,
		note: note.trim()
	})}\n`
);
console.log(note);
console.log(
	`Wrote ${target}${unread.length ? `; ${unread.length} unread, run again to retry them` : ''}`
);
