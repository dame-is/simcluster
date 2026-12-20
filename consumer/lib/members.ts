/**
 * Who is in the cluster: the accounts the labeler mods.ver.ooo labels
 * simcluster or simcluster-friends, read with com.atproto.label.queryLabels
 * (as the saved graph was). The labeler has thousands of other labels, so
 * a full read is about fifty pages; after the first, the consumer asks only
 * for labels newer than its cursor, and reads everything again now and then
 * in case a label went without a negation to say so.
 *
 * What a change means for the tables (who joined, who left, and when) is
 * decided in SQL, by simcluster.set_labels().
 */

import { getJson, type FetchJson } from './net.ts';

export const MEMBER_LABELS = ['simcluster', 'simcluster-friends'];

export type Label = { uri: string; val: string; neg?: boolean; cts: string; exp?: string };

/** The labeler's service address, from its DID document. */
export async function labelerEndpoint(
	did: string,
	plc = 'https://plc.directory',
	get: FetchJson = getJson
) {
	const { status, body } = await get(`${plc}/${did}`);
	const service = Array.isArray(body?.service)
		? body.service.find((s: any) => typeof s?.id === 'string' && s.id.endsWith('#atproto_labeler'))
		: null;
	if (status !== 200 || typeof service?.serviceEndpoint !== 'string') {
		throw new Error(`labeler ${did} has no #atproto_labeler service (${status})`);
	}
	return String(service.serviceEndpoint).replace(/\/+$/, '');
}

/** Just the labels that say who is a member, on accounts (not posts). */
export function memberLabels(labels: readonly unknown[], labeler: string): Label[] {
	const out: Label[] = [];
	for (const l of labels as any[]) {
		if (!l || l.src !== labeler || typeof l.uri !== 'string' || !l.uri.startsWith('did:')) continue;
		if (!MEMBER_LABELS.includes(l.val) || typeof l.cts !== 'string') continue;
		out.push({
			uri: l.uri,
			val: l.val,
			cts: l.cts,
			...(l.neg ? { neg: true } : {}),
			...(typeof l.exp === 'string' ? { exp: l.exp } : {})
		});
	}
	return out;
}

/**
 * The labeler's labels after `cursor` (all of them without one), and the
 * cursor to ask from next time.
 */
export async function readLabels(
	endpoint: string,
	labeler: string,
	cursor: string | null,
	get: FetchJson = getJson
): Promise<{ labels: Label[]; cursor: string | null; pages: number }> {
	const labels: Label[] = [];
	let next = cursor;
	let pages = 0;
	for (;;) {
		const q = new URLSearchParams({ uriPatterns: '*', sources: labeler, limit: '250' });
		if (next) q.set('cursor', next);
		const { status, body } = await get(`${endpoint}/xrpc/com.atproto.label.queryLabels?${q}`);
		if (status !== 200) throw new Error(`queryLabels: ${status} ${body?.error ?? ''}`);
		pages += 1;
		const page = Array.isArray(body?.labels) ? body.labels : [];
		labels.push(...memberLabels(page, labeler));
		if (!page.length || typeof body?.cursor !== 'string' || body.cursor === next) break;
		next = body.cursor;
		if (pages >= 1000) throw new Error('queryLabels: more than 1000 pages; stopping');
	}
	return { labels, cursor: next, pages };
}
