#!/usr/bin/env node
/*
 * Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
 * scripts/gather-graph-blocks.mjs). Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.
 */
/**
 * Adds the blocks layer to a graph file the Map room reads
 * (static/graph/<id>.json): how often the accounts of each community block
 * the accounts of each, counted by group and never by account.
 *
 *   node scripts/gather-graph-blocks.mjs static/graph/simcluster.json [--cached] [--cache DIR]
 *
 * Two reads, both public and signed out, of every block one of the file's
 * accounts has on another, made directly or through a block list it
 * subscribes to:
 *
 *  1. Each account's own app.bsky.graph.block records, from its PDS
 *     (com.atproto.repo.listRecords). The record is the block, and says
 *     when it was made. Most of what comes back names accounts outside the
 *     graph (half a million records for the sample) and is dropped.
 *  2. The AppView's app.bsky.graph.getRelationships for every pair, 30
 *     accounts a request and each pair asked once: about N²/60 requests
 *     (5,058 for the sample's 537). It is the only place a block through a
 *     list shows, and it stands in for an account whose PDS does not answer.
 *
 * A direct block is one either read found. The whole run is about ten
 * minutes for the sample, paced under Bluesky's documented 3,000 requests
 * per five minutes.
 *
 * What is read, account by account, goes into the cache folder
 * (.graph-cache/<id>/blocks.json, ignored by git) and stays there. The
 * graph file gets only a summary of it (`BlockSummary` in
 * src/lib/map/networkBlocks.ts): for each view, and for each level of its
 * communities whose every group has at least ten accounts, how many blocks
 * each group's accounts made on each group's, and how many of the accounts
 * on each side they involve. Its "Blocks" note is written too, and the rest
 * of the file is left as it was. Which list a list block came through is
 * not kept anywhere: a list's name is its author's word for the people on it.
 *
 * With --cached nothing is read from the network: the summary is made again
 * from the cache, as when the communities have changed.
 *
 * The finer communities are the ones the map finds in the browser, so this
 * runs the map's own code to find them, and that code is TypeScript: it
 * needs a Node that runs .ts files (22.18 or later).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { args, cacheDir, readJson, writeJson } from './graph-analysis/lib.mjs';
import { communityLevels, MAX_SPLIT } from '../src/lib/map/networkCommunities.ts';
import { buildView, parseGraph } from '../src/lib/map/networkGraph.ts';
import { summarizeBlocks } from '../src/lib/map/networkBlocks.ts';

const opts = args();
const path = opts._[0];
if (!path) {
	console.error(
		'usage: node scripts/gather-graph-blocks.mjs static/graph/<id>.json [--cached] [--cache DIR]'
	);
	process.exit(1);
}
const sample = JSON.parse(readFileSync(path, 'utf8'));
const dids = sample.nodes.map((n) => n.did);
const at = new Map(dids.map((did, i) => [did, i]));
const CACHE = join(cacheDir(opts, sample.id ?? 'sample'), 'blocks.json');
const APPVIEW = 'https://public.api.bsky.app';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (n) => n.toLocaleString('en-US');

/** A JSON GET that waits out a 429 and retries a dropped connection. */
async function getJson(url, tries = 5) {
	for (let t = 0; t < tries; t++) {
		try {
			const res = await fetch(url, {
				signal: AbortSignal.timeout(25_000),
				headers: { accept: 'application/json' }
			});
			if (res.status === 429) {
				const reset = Number(res.headers.get('ratelimit-reset')) * 1000;
				await sleep(
					reset > Date.now() ? Math.min(reset - Date.now() + 500, 300_000) : 5000 * (t + 1)
				);
				continue;
			}
			if (!res.ok) return { error: `HTTP ${res.status}` };
			return { body: await res.json() };
		} catch (e) {
			if (t === tries - 1) return { error: String(e?.cause?.code ?? e?.message ?? e) };
			await sleep(1500 * (t + 1));
		}
	}
	return { error: 'rate limited' };
}

async function pool(items, n, fn) {
	let next = 0;
	await Promise.all(
		Array.from({ length: n }, async () => {
			while (next < items.length) await fn(items[next++]);
		})
	);
}

async function pdsOf(did) {
	const url = did.startsWith('did:web:')
		? `https://${decodeURIComponent(did.slice(8))}/.well-known/did.json`
		: `https://plc.directory/${did}`;
	const { body } = await getJson(url);
	return (
		body?.service
			?.find((s) => String(s.id).endsWith('#atproto_pds'))
			?.serviceEndpoint?.replace(/\/$/, '') ?? null
	);
}

if (!opts.cached) await gather();
summarize();

/**
 * Reads every block between the file's accounts from the network and keeps
 * it in the cache folder, account by account, with the accounts named by
 * DID so it still lines up with a file rebuilt in another order.
 */
async function gather() {
	/* ── 1. Each account's own block records ── */

	/** `when[a].get(b)`: the month `a`'s block on `b` was made, for every direct block read from a repo. */
	const when = dids.map(() => new Map());
	const unread = [];
	let records = 0;
	let done = 0;
	await pool(dids, 10, async (did) => {
		const a = at.get(did);
		const pds = await pdsOf(did);
		let cursor;
		let failed = !pds;
		for (let page = 0; pds && page < 5000; page++) {
			const q = new URLSearchParams({
				repo: did,
				collection: 'app.bsky.graph.block',
				limit: '100'
			});
			if (cursor) q.set('cursor', cursor);
			const { body, error } = await getJson(`${pds}/xrpc/com.atproto.repo.listRecords?${q}`);
			if (error) {
				failed = true;
				break;
			}
			for (const { value } of body.records ?? []) {
				records += 1;
				const b = at.get(value?.subject);
				if (b === undefined || b === a) continue;
				// Blocking someone twice leaves two records; the first is when it began.
				const month = /^\d{4}-\d{2}/.test(value.createdAt ?? '') ? value.createdAt.slice(0, 7) : '';
				const seen = when[a].get(b);
				if (seen === undefined || (month && (!seen || month < seen))) when[a].set(b, month);
			}
			cursor = body.cursor;
			if (!cursor || !body.records?.length) break;
		}
		if (failed) unread.push(a);
		if (++done % 50 === 0) console.log(`repos: ${done} of ${dids.length}`);
	});
	const fromRepos = when.reduce((sum, m) => sum + m.size, 0);
	console.log(
		`repos: ${records} block records, ${fromRepos} of them between accounts here, ${unread.length} repos unread`
	);

	/* ── 2. Every pair, from the AppView ── */

	const jobs = [];
	for (let i = 0; i < dids.length - 1; i++)
		for (let j = i + 1; j < dids.length; j += 30) jobs.push([i, dids.slice(j, j + 30)]);
	const listed = dids.map(() => new Set());
	let asked = 0;
	let unanswered = 0;
	let fromAppView = 0;
	await pool(jobs, 6, async ([i, others]) => {
		const q = new URLSearchParams({ actor: dids[i] });
		for (const other of others) q.append('others', other);
		const { body, error } = await getJson(`${APPVIEW}/xrpc/app.bsky.graph.getRelationships?${q}`);
		if (error) unanswered += 1;
		for (const r of body?.relationships ?? []) {
			const j = at.get(r.did);
			if (j === undefined) continue;
			for (const [a, b, direct, byList] of [
				[i, j, r.blocking, r.blockingByList],
				[j, i, r.blockedBy, r.blockedByList]
			]) {
				if (direct && !when[a].has(b)) {
					when[a].set(b, '');
					fromAppView += 1;
				}
				if (byList) listed[a].add(b);
			}
		}
		if (++asked % 500 === 0) console.log(`pairs: ${asked} of ${jobs.length} requests`);
		await sleep(450);
	});
	if (unanswered) {
		console.error(
			`${unanswered} of ${jobs.length} AppView requests went unanswered; nothing written. Run it again.`
		);
		process.exit(1);
	}

	const sorted = (list) => [...list].sort((a, b) => a - b);
	const out = when.map((m) => sorted(m.keys()));
	writeJson(CACHE, {
		read: `${new Date().toISOString().slice(0, 19)}Z`,
		dids,
		out,
		when: when.map((m, a) => out[a].map((b) => m.get(b))),
		lists: listed.map((set, a) => sorted([...set].filter((b) => !when[a].has(b)))),
		records,
		fromAppView,
		unread: unread.length
	});
	console.log(`Kept the blocks, account by account, in ${CACHE}`);
}

/**
 * The graph file's summary of the cached blocks: each view's communities,
 * split as finely as the map splits them, and the blocks from each group on
 * each. The blocks themselves stay in the cache.
 */
function summarize() {
	const cache = readJson(CACHE, null);
	if (!cache) {
		console.error(`No blocks in ${CACHE}: run this without --cached to read them.`);
		process.exit(1);
	}
	const from = new Map(cache.dids.map((did, j) => [did, j]));
	const missing = dids.filter((did) => !from.has(did));
	if (missing.length) {
		console.error(
			`${missing.length} accounts here are not in ${CACHE}: run this without --cached to read them.`
		);
		process.exit(1);
	}
	// The cache's accounts, renumbered as the file has them; any the file no longer has are dropped.
	const here = (j) => at.get(cache.dids[j]);
	const raw = { out: [], when: [], lists: [] };
	for (const did of dids) {
		const j = from.get(did);
		const kept = cache.out[j].flatMap((k, n) => (here(k) === undefined ? [] : [n]));
		raw.out.push(kept.map((n) => here(cache.out[j][n])));
		raw.when.push(kept.map((n) => cache.when[j][n]));
		raw.lists.push(cache.lists[j].flatMap((k) => (here(k) === undefined ? [] : [here(k)])));
	}

	const { blocks: _old, ...plain } = sample;
	const graph = parseGraph(plain);
	const views = graph.views.map((v) => {
		const view = buildView(graph, v.id);
		return { id: view.id, ids: view.ids, levels: communityLevels(view, MAX_SPLIT) };
	});
	const summary = summarizeBlocks(raw, graph.links, views, cache.read.slice(0, 10));
	const { all } = summary;
	sample.blocks = summary;
	const note = [
		'Blocks',
		`${fmt(cache.records)} app.bsky.graph.block records read from each account's own PDS with com.atproto.repo.listRecords, ` +
			`and every pair of accounts asked of the public AppView's app.bsky.graph.getRelationships, ${cache.read}. ` +
			`${fmt(all.count)} blocks are on another account here` +
			(cache.fromAppView
				? ` (${cache.fromAppView} known from the AppView alone${cache.unread ? `: ${cache.unread} PDS did not answer` : ''})`
				: '') +
			`. ${fmt(all.listed)} more pairs are kept apart by a block list one of the two subscribes to, which only the AppView shows; which list is not kept. ` +
			`This file holds only how many blocks each community's accounts made on each community's, for groups of at least ${summary.min} accounts. Who blocks whom is not in it.`
	];
	sample.notes = [...sample.notes.filter(([term]) => term !== 'Blocks'), note];
	writeFileSync(path, `${JSON.stringify(sample)}\n`);
	for (const v of summary.views) {
		const levels = v.levels.map(
			(l) => `${l.clusters.length} groups (smallest ${Math.min(...l.size)})`
		);
		console.log(`${v.id}: ${fmt(v.count)} blocks; levels: ${levels.join(', ')}`);
	}
	console.log(`Wrote the summary to ${path}`);
}
