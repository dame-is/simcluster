import { describe, expect, it } from 'vitest';
import { canStillEdit, editedRecord, editProblem, openForEdit, type Opened } from './edit.ts';
import fixtures from './fixtures/records.json';
import type { PostRecord } from './post.ts';

const record = (key: keyof typeof fixtures) =>
	structuredClone(fixtures[key].value) as unknown as PostRecord;

const opened = (key: keyof typeof fixtures): Opened => {
	const out = openForEdit(record(key));
	if ('error' in out) throw new Error(out.error);
	return out;
};

describe('editProblem', () => {
	const base = record('replyFacets');

	it('takes a change to the words, languages, facet places and descriptions', () => {
		const next = structuredClone(base);
		next.text = `Edited. ${base.text}`;
		next.langs = ['en', 'fr'];
		next.facets![0].index = { byteStart: 93, byteEnd: 106 };
		expect(editProblem(base, next)).toBeNull();

		const pictured = record('recordWithMedia');
		const described = structuredClone(pictured);
		if (described.embed?.$type !== 'app.bsky.embed.recordWithMedia') throw new Error('shape');
		if (described.embed.media.$type !== 'app.bsky.embed.images') throw new Error('shape');
		described.embed.media.images[0].alt = 'A sunset';
		expect(editProblem(pictured, described)).toBeNull();
	});

	it('refuses a change to the reply, the time or what a facet points at', () => {
		const reply = structuredClone(base);
		reply.reply!.parent = reply.reply!.root;
		expect(editProblem(base, reply)).toMatch(/^reply/);

		const later = { ...structuredClone(base), createdAt: '2026-12-15T00:00:00.000Z' };
		expect(editProblem(base, later)).toBe('createdAt');

		const pointed = structuredClone(base);
		pointed.facets![0].features = [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:x' }];
		expect(editProblem(base, pointed)).toMatch(/^facets/);

		const more = structuredClone(base);
		more.facets!.push({
			index: { byteStart: 0, byteEnd: 7 },
			features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'flashes' }]
		});
		expect(editProblem(base, more)).toBe('facets');
	});

	it('lets a content warning be added but not taken off', () => {
		const warned = { ...structuredClone(base), labels: selfLabels('nudity') };
		expect(editProblem(base, warned)).toBeNull();
		expect(editProblem(warned, base)).toBe('labels');
		expect(editProblem(warned, { ...warned, labels: selfLabels('nudity', 'porn') })).toBeNull();
	});
});

function selfLabels(...vals: string[]) {
	return {
		$type: 'com.atproto.label.defs#selfLabels' as const,
		values: vals.map((val) => ({ val }))
	};
}

describe('openForEdit', () => {
	it('writes a shortened link out in full again', () => {
		const uri = 'https://example.com/a/very/long/path/to/lamps';
		const short: PostRecord = {
			$type: 'app.bsky.feed.post',
			text: 'see example.com/a/very/long/...',
			createdAt: '2026-12-20T10:00:00.000Z',
			facets: [
				{
					index: { byteStart: 4, byteEnd: 31 },
					features: [{ $type: 'app.bsky.richtext.facet#link', uri }]
				}
			]
		};
		expect(openForEdit(short)).toMatchObject({ raw: `see ${uri}` });
	});

	it('keeps a link that is whole as written, and the pictures’ descriptions', () => {
		const { raw, alts } = opened('imagesFacets');
		expect(raw).toBe('Internet Friends\n\nView full comic at: \nxkcd.com/3338/');
		expect(alts).toHaveLength(1);
		expect(alts[0]).toMatch(/^Comic\./);
	});

	it('keeps a bare domain as it was written', () => {
		const bare: PostRecord = {
			$type: 'app.bsky.feed.post',
			text: 'see example.com',
			createdAt: '2026-12-20T10:00:00.000Z',
			facets: [
				{
					index: { byteStart: 4, byteEnd: 15 },
					features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'https://example.com' }]
				}
			]
		};
		expect(openForEdit(bare)).toMatchObject({ raw: 'see example.com' });
	});

	it('keeps the DID each mention pointed to', () => {
		const { raw, dids } = opened('replyFacets');
		expect(raw).toBe(record('replyFacets').text);
		expect(dids.get('flashes.blue')).toBe('did:plc:24kqkpfy6z7avtgu3qg57vvl');
	});

	it('refuses a post with a link on words other than its address', () => {
		const odd: PostRecord = {
			$type: 'app.bsky.feed.post',
			text: 'read this',
			createdAt: '2026-12-20T10:00:00.000Z',
			facets: [
				{
					index: { byteStart: 5, byteEnd: 9 },
					features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'https://example.com/' }]
				}
			]
		};
		expect(openForEdit(odd)).toEqual({ error: expect.stringContaining('words other than') });
	});
});

describe('editedRecord', () => {
	it('gives back the same record when nothing changed', () => {
		for (const key of ['imagesFacets', 'replyFacets', 'recordWithMedia'] as const) {
			const { raw, dids, alts } = opened(key);
			expect(editedRecord(record(key), { raw, dids, alts })).toEqual(record(key));
		}
	});

	it('moves the facets with the words, and keeps their shape and everything else', () => {
		const current = record('replyFacets');
		const { raw, dids, alts } = opened('replyFacets');
		const next = editedRecord(current, { raw: `To be clear: ${raw}`, dids, alts });
		if ('error' in next) throw new Error(next.error);
		expect(next.text.startsWith('To be clear: Flashes')).toBe(true);
		expect(next.facets).toEqual([
			{ ...current.facets![0], index: { byteStart: 98, byteEnd: 111 } }
		]);
		expect(next.reply).toEqual(current.reply);
		expect(next.createdAt).toBe(current.createdAt);
		expect(editProblem(current, next)).toBeNull();
	});

	it('changes the pictures’ descriptions', () => {
		const { raw, dids } = opened('imagesFacets');
		const next = editedRecord(record('imagesFacets'), { raw, dids, alts: ['A comic'] });
		if ('error' in next) throw new Error(next.error);
		expect(next.embed).toMatchObject({ images: [{ alt: 'A comic' }] });
	});

	it('refuses to add a link, or a post with nothing left in it', () => {
		const { raw, dids, alts } = opened('replyFacets');
		expect(
			editedRecord(record('replyFacets'), { raw: `${raw} and example.com`, dids, alts })
		).toEqual({ error: expect.stringContaining('mentions, links or tags') });
		expect(editedRecord(record('replyFacets'), { raw: '   ', dids, alts })).toEqual({
			error: expect.stringContaining('needs some words')
		});
		const pictured = opened('imagesFacets');
		expect(editedRecord(record('imagesFacets'), { ...pictured, raw: '' })).toEqual({
			error: expect.stringContaining('mentions, links or tags')
		});
	});
});

describe('canStillEdit', () => {
	const at = '2026-12-20T10:00:00.000Z';
	const t = Date.parse(at);

	it('offers an edit for four and a half minutes', () => {
		expect(canStillEdit(at, t + 60_000)).toBe(true);
		expect(canStillEdit(at, t + 4 * 60_000 + 29_000)).toBe(true);
		expect(canStillEdit(at, t + 4 * 60_000 + 31_000)).toBe(false);
		expect(canStillEdit('not a date', t)).toBe(false);
	});
});
