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
