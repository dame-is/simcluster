import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { accountFeatures, wholeRead } from './accounts.mjs';
import { accountPath, writeJson } from './lib.mjs';

/** Which accounts the measures and the report's coverage count as read (./accounts.mjs), on a made-up cache. */

const NOW = '2026-12-20T00:00:00Z';
const WHOLE = 'did:plc:whole';
const PART = 'did:plc:part';
const NONE = 'did:plc:none';
const KINDS = { feed: 'posts_per_day', likes: 'like_of', follows: 'follow_set' };
let dir;

beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), 'graph-cache-'));
	const save = (kind, did, value) => writeJson(accountPath(dir, kind, did), value);
	const row = { at: '2026-12-19T00:00:00Z', of: WHOLE };
	const feed = { items: [], gathered: NOW, cutoff: '2026-09-21T00:00:00Z' };
	writeJson(join(dir, 'meta.json'), { gathered: NOW });
	save('feed', WHOLE, { ...feed, error: null });
	save('likes', WHOLE, { rows: [row], gathered: NOW, error: null });
	save('follows', WHOLE, { subjects: [PART], source: 'pds' });
	// A server that failed partway, and a connection that dropped.
	save('feed', PART, { ...feed, error: 0 });
	save('likes', PART, { rows: [row], gathered: NOW, error: 500 });
	save('follows', PART, { subjects: [WHOLE], source: 'appview', error: 0 });
	save('likes', NONE, { error: 'no pds' });
});

afterAll(() => rmSync(dir, { recursive: true }));

it('counts an account as read where the measures use what was read, and nowhere else', () => {
	const sample = {
		nodes: [WHOLE, PART, NONE].map((did) => ({ did, f: [0, 0] })),
		facets: [
			{ key: 'host', values: [{ label: 'a host' }] },
			{ key: 'origin', values: [{ label: 'an origin' }] }
		]
	};
	const accounts = accountFeatures(dir, sample);
	for (const [kind, measure] of Object.entries(KINDS)) {
		const read = [WHOLE, PART, NONE].filter((did) => wholeRead(dir, kind, did));
		expect(read, kind).toEqual([WHOLE]);
		expect(
			[...accounts].filter(([, a]) => measure in a).map(([did]) => did),
			kind
		).toEqual(read);
	}
});
