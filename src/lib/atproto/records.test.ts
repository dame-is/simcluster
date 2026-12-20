import { describe, expect, it } from 'vitest';
import { COLLECTIONS, GROUP, ROOMS_SPACE } from './config.ts';
import {
	idOf,
	make,
	parseUri,
	presenceOf,
	PRESENCE_WINDOW,
	removed,
	tid,
	toDb,
	uriOf,
	uriOfId,
	voteKey,
	type Rec
} from './records.ts';
import type { Stroke } from '#lib/data/types.ts';

const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const NOW = Date.parse('2026-12-20T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const names = (did: string) => ({ [ADA]: 'Ada', [BO]: 'Bo' })[did] ?? did;

/** A record in someone's repo, from what `make` builds. */
function rec(repo: string, write: ReturnType<(typeof make)[keyof typeof make]>): Rec {
	if (!write) throw new Error('the record did not fit its lexicon');
	return { repo, collection: write.collection, rkey: write.rkey, value: write.record };
}

describe('tid', () => {
	it('makes 13-character keys in the TID alphabet, each later than the last', () => {
		const a = tid(NOW);
		const b = tid(NOW);
		const c = tid(NOW - 60_000);
		expect(a).toMatch(/^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/);
		expect(b > a).toBe(true);
		expect(c > b).toBe(true);
	});
});

describe('URIs', () => {
	it('point into the rooms space and read back', () => {
		const uri = uriOf(ADA, COLLECTIONS.thread, '3abc');
		expect(uri).toBe(`${ROOMS_SPACE}/${ADA}/${COLLECTIONS.thread}/3abc`);
		expect(parseUri(uri)).toEqual({ repo: ADA, collection: COLLECTIONS.thread, rkey: '3abc' });
		expect(uriOfId(COLLECTIONS.thread, idOf(ADA, '3abc'))).toBe(uri);
	});

	it('refuse anything outside the rooms space', () => {
		expect(parseUri(`at://${ADA}/${COLLECTIONS.thread}/3abc`)).toBeNull();
		expect(parseUri(`at:space/${GROUP.did}/other.type/self/${ADA}/x.y.z/1`)).toBeNull();
		expect(parseUri(`${ROOMS_SPACE}/${ADA}/${COLLECTIONS.thread}`)).toBeNull();
		expect(uriOfId(COLLECTIONS.thread, 'no-slash')).toBeNull();
	});
});

describe('make', () => {
	it('builds records that fit their lexicons', () => {
		expect(make.message('hi', NOW)?.record).toEqual({
			$type: COLLECTIONS.message,
			text: 'hi',
			createdAt: iso(NOW)
		});
		expect(make.answer('rabbit-hole', 'moss', NOW)?.rkey).toBe('rabbit-hole');
		expect(make.presence('chat', NOW)?.rkey).toBe('self');
		expect(make.experiment('A thing', '', 'https://example.com/', NOW)?.record).not.toHaveProperty(
			'about'
		);
	});

	it('refuses what does not fit', () => {
		expect(make.message('x'.repeat(2001), NOW)).toBeNull();
		expect(make.reply('not-an-id', 'hi', NOW)).toBeNull();
		expect(make.score('circle', 100.1, NOW)).toBeNull();
		expect(make.score('reaction', Number.NaN, NOW)).toBeNull();
	});

	it('keeps circle scores in tenths of a percent', () => {
		expect(make.score('circle', 87.34, NOW)?.record.value).toBe(873);
		expect(make.score('reaction', 211.6, NOW)?.record.value).toBe(212);
	});
});

describe('toDb', () => {
	it('turns records into the rooms’ data, in order', () => {
		const later = rec(BO, make.message('second', NOW - 1000));
		const first = rec(ADA, make.message('first', NOW - 5000));
		const db = toDb([later, first], names, NOW);
		expect(db.messages.map((m) => [m.by.name, m.text])).toEqual([
			['Ada', 'first'],
			['Bo', 'second']
		]);
		expect(db.messages[0].id).toBe(idOf(ADA, first.rkey));
		expect(db.messages[0].by.id).toBe(ADA);
	});

	it('links replies to their thread and drops replies to nothing', () => {
		const thread = rec(ADA, make.thread('Hello', 'Body', NOW - 9000));
		const threadId = idOf(ADA, thread.rkey);
		const reply = rec(BO, make.reply(threadId, 'Hi Ada', NOW - 8000));
		const stray = rec(BO, make.reply(idOf(ADA, 'missing'), 'Hm', NOW - 8000));
		const db = toDb([thread, reply, stray], names, NOW);
		expect(db.threads).toHaveLength(1);
		expect(db.replies.filter((r) => r.thread === threadId).map((r) => r.body)).toEqual(['Hi Ada']);
	});

	it('counts one vote a person an experiment', () => {
		const experiment = rec(ADA, make.experiment('Toy', 'A toy', 'example.com/toy', NOW - 9000));
		const id = idOf(ADA, experiment.rkey);
		const votes = [
			rec(ADA, make.vote(id, NOW - 8000)),
			rec(BO, make.vote(id, NOW - 7000)),
			rec(BO, make.vote(id, NOW - 6000))
		];
		const db = toDb([experiment, ...votes], names, NOW);
		expect(db.experiments[0].votes).toEqual([ADA, BO]);
		expect(voteKey(votes, BO, uriOfId(COLLECTIONS.experiment, id)!)).toBe(votes[1].rkey);
		expect(voteKey(votes, 'did:plc:nobody', uriOfId(COLLECTIONS.experiment, id)!)).toBeNull();
	});

	it('leaves out links that are not http(s) or a path here', () => {
		const bad: Rec = {
			repo: BO,
			collection: COLLECTIONS.experiment,
			rkey: tid(NOW),
			value: {
				$type: COLLECTIONS.experiment,
				title: 'Click me',
				url: 'javascript:alert(1)',
				createdAt: iso(NOW)
			}
		};
		expect(toDb([bad], names, NOW).experiments).toEqual([]);
	});

	it('leaves out records that do not fit their lexicon, or are another app’s', () => {
		const wrongType: Rec = {
			repo: BO,
			collection: COLLECTIONS.message,
			rkey: tid(NOW),
			value: { $type: COLLECTIONS.thread, text: 'hi', createdAt: iso(NOW) }
		};
		const noDate: Rec = {
			repo: BO,
			collection: COLLECTIONS.message,
			rkey: tid(NOW),
			value: { $type: COLLECTIONS.message, text: 'hi' }
		};
		const other: Rec = {
			repo: BO,
			collection: 'app.bsky.feed.post',
			rkey: tid(NOW),
			value: { $type: 'app.bsky.feed.post', text: 'hi', createdAt: iso(NOW) }
		};
		expect(toDb([wrongType, noDate, other], names, NOW).messages).toEqual([]);
	});

	it('never dates a post later than now', () => {
		const ahead = rec(BO, make.message('from the future', NOW + 86_400_000));
		expect(toDb([ahead], names, NOW).messages[0].at).toBe(NOW);
	});

	it('reads scores back as the arcade counts them, and drops impossible ones', () => {
		const circle = rec(ADA, make.score('circle', 91.2, NOW));
		const reaction = rec(BO, make.score('reaction', 240, NOW));
		const silly: Rec = {
			repo: BO,
			collection: COLLECTIONS.score,
			rkey: tid(NOW),
			value: { $type: COLLECTIONS.score, game: 'circle', value: 5000, createdAt: iso(NOW) }
		};
		const db = toDb([circle, reaction, silly], names, NOW);
		expect(db.scores.map((s) => [s.game, s.value])).toEqual([
			['circle', 91.2],
			['reaction', 240]
		]);
	});

	it('keeps an answer only under its own question’s key', () => {
		const good = rec(ADA, make.answer('rabbit-hole', 'Moss', NOW));
		const misfiled: Rec = { ...rec(BO, make.answer('rabbit-hole', 'Ferns', NOW)), rkey: 'other' };
		expect(toDb([good, misfiled], names, NOW).answers.map((a) => a.text)).toEqual(['Moss']);
	});

	it('keeps only the newest 400 chat lines', () => {
		const lines = Array.from({ length: 410 }, (_, i) =>
			rec(ADA, make.message(`line ${i}`, NOW - (410 - i) * 1000))
		);
		const db = toDb(lines, names, NOW);
		expect(db.messages).toHaveLength(400);
		expect(db.messages[0].text).toBe('line 10');
	});
});

describe('moderation', () => {
	const message = rec(BO, make.message('spam', NOW));
	const uri = uriOf(BO, message.collection, message.rkey);
	const label = (repo: string, val: string): Rec => ({
		repo,
		collection: 'com.atproto.label.record',
		rkey: tid(NOW),
		value: { $type: 'com.atproto.label.record', uri, val, cts: iso(NOW) }
	});

	it('leaves out what the group takes down or hides', () => {
		expect(removed([label(GROUP.did, '!takedown')])).toEqual(new Set([uri]));
		expect(toDb([message, label(GROUP.did, '!takedown')], names, NOW).messages).toEqual([]);
		expect(toDb([message, label(GROUP.did, '!hide')], names, NOW).messages).toEqual([]);
	});

	it('ignores labels from anyone but the group, and labels that remove nothing', () => {
		expect(toDb([message, label(ADA, '!takedown')], names, NOW).messages).toHaveLength(1);
		expect(toDb([message, label(GROUP.did, 'spoiler')], names, NOW).messages).toHaveLength(1);
	});
});

describe('presenceOf', () => {
	it('lists who has said lately where they are', () => {
		const recent = rec(ADA, make.presence('chat', NOW - 30_000));
		const old = rec(BO, make.presence('forum', NOW - PRESENCE_WINDOW - 1));
		expect(presenceOf([recent, old], NOW)).toEqual([{ did: ADA, place: 'chat', at: NOW - 30_000 }]);
	});

	it('ignores places that are not on the floor, and clocks far ahead', () => {
		const nowhere: Rec = {
			...rec(ADA, make.presence('chat', NOW)),
			value: { $type: COLLECTIONS.presence, place: 'roof', updatedAt: iso(NOW) }
		};
		const ahead = rec(BO, make.presence('chat', NOW + 5 * 60_000));
		expect(presenceOf([nowhere, ahead], NOW)).toEqual([]);
	});
});

describe('the whiteboard', () => {
	const marker = (points: number[], color: Stroke['color'] = 'data-1', width = 8): Stroke => ({
		tool: 'marker',
		color,
		width,
		points
	});
	const eraser = (points: number[], width = 64): Stroke => ({
		tool: 'eraser',
		color: 'ink',
		width,
		points
	});

	it('writes strokes as one record, with no colour on an eraser', () => {
		const write = make.drawing([marker([1, 2, 3, 4]), eraser([5, 6])], NOW);
		expect(write?.collection).toBe(COLLECTIONS.drawing);
		expect(write?.record).toEqual({
			$type: COLLECTIONS.drawing,
			strokes: [
				{ tool: 'marker', color: 'data-1', width: 8, points: [1, 2, 3, 4] },
				{ tool: 'eraser', width: 64, points: [5, 6] }
			],
			createdAt: iso(NOW)
		});
	});

	it('refuses a drawing its lexicon would not take', () => {
		expect(make.drawing([], NOW)).toBeNull();
		expect(make.drawing([marker([-1, 0])], NOW)).toBeNull();
		expect(make.drawing([marker([1.5, 2])], NOW)).toBeNull();
		expect(make.drawing([marker(Array(2002).fill(1))], NOW)).toBeNull();
		expect(make.drawing(Array(65).fill(marker([1, 1])), NOW)).toBeNull();
	});

	it('reads strokes back in the order they were drawn, across members', () => {
		const db = toDb(
			[
				rec(BO, make.drawing([eraser([10, 10])], NOW - 1000)),
				rec(ADA, make.drawing([marker([10, 10, 20, 20])], NOW - 5000))
			],
			names,
			NOW
		);
		expect(db.drawings.map((d) => [d.by.name, d.strokes[0].tool])).toEqual([
			['Ada', 'marker'],
			['Bo', 'eraser']
		]);
	});

	it('holds strokes to the board and to their tool’s widths', () => {
		const raw = {
			$type: COLLECTIONS.drawing,
			strokes: [
				{ tool: 'marker', color: 'data-9', width: 200, points: [0, 5000, 10, 20, 7] },
				{ tool: 'eraser', color: 'data-2', width: 1, points: [3, 4] },
				{ tool: 'spraycan', width: 8, points: [3, 4] }
			],
			createdAt: iso(NOW)
		};
		const [drawing] = toDb(
			[{ repo: ADA, collection: COLLECTIONS.drawing, rkey: tid(NOW), value: raw }],
			names,
			NOW
		).drawings;
		expect(drawing.strokes).toEqual([
			{ tool: 'marker', color: 'ink', width: 48, points: [0, 4000, 10, 20] },
			{ tool: 'eraser', color: 'ink', width: 8, points: [3, 4] }
		]);
	});

	it('waits to draw a drawing dated ahead of now', () => {
		const ahead = rec(BO, make.drawing([eraser([10, 10])], NOW + 10 * 60_000));
		const slightly = rec(ADA, make.drawing([marker([1, 1])], NOW + 30_000));
		const db = toDb([ahead, slightly], names, NOW);
		expect(db.drawings.map((d) => d.by.name)).toEqual(['Ada']);
		expect(db.drawings[0].at).toBe(NOW);
		expect(toDb([ahead], names, NOW + 10 * 60_000).drawings).toHaveLength(1);
	});

	it('leaves out a drawing the group hides', () => {
		const drawing = rec(BO, make.drawing([eraser([10, 10])], NOW));
		const label = {
			repo: GROUP.did,
			collection: 'com.atproto.label.record',
			rkey: '1',
			value: {
				$type: 'com.atproto.label.record',
				uri: uriOf(BO, drawing.collection, drawing.rkey),
				val: '!hide'
			}
		};
		expect(toDb([drawing, label], names, NOW).drawings).toEqual([]);
	});

	it('reads notes, held to the board, lowest first', () => {
		const a = rec(ADA, make.note('first', 100, 100, 'data-2', NOW - 3000));
		const b = rec(BO, make.note('second', 5990, 3990, 'data-3', NOW - 2000));
		const moved = rec(
			ADA,
			make.renote(
				a.rkey,
				{ text: 'first', x: 300, y: 100, color: 'data-2', createdAt: iso(NOW - 3000) },
				NOW - 1000
			)
		);
		expect(toDb([a, b], names, NOW).notes.map((n) => n.text)).toEqual(['first', 'second']);
		const db = toDb([moved, b], names, NOW);
		expect(db.notes.map((n) => [n.text, n.x])).toEqual([
			['second', 5760],
			['first', 300]
		]);
		expect(db.notes[1].at).toBe(NOW - 3000);
		expect(db.notes[1].moved).toBe(NOW - 1000);
	});

	it('gives a note of no colour it knows the first one', () => {
		const raw = { $type: COLLECTIONS.note, text: 'hm', x: 0, y: 0, createdAt: iso(NOW) };
		const db = toDb(
			[{ repo: ADA, collection: COLLECTIONS.note, rkey: tid(NOW), value: raw }],
			names,
			NOW
		);
		expect(db.notes[0].color).toBe('data-1');
	});

	it('refuses a note its lexicon would not take', () => {
		expect(make.note('x'.repeat(201), 0, 0, 'data-1', NOW)).toBeNull();
		expect(make.note('hi', 0, 4001, 'data-1', NOW)).toBeNull();
	});

	it('checks a record once, however often the rooms are rebuilt', () => {
		const drawing = rec(ADA, make.drawing([marker([1, 2, 3, 4])], NOW));
		const first = toDb([drawing], names, NOW).drawings[0].strokes[0];
		const again = toDb([drawing], names, NOW).drawings[0].strokes[0];
		expect(again).toBe(first);
	});
});
