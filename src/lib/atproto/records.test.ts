import { describe, expect, it } from 'vitest';
import { COLLECTIONS, GROUP, LABEL, ROOMS_SPACE } from './config.ts';
import {
	ballotKeys,
	check,
	idOf,
	labelRecord,
	labelsOf,
	LINGER_MS,
	nextChange,
	make,
	parseUri,
	PRESENCE_WINDOW,
	presenceOf,
	reactionKeys,
	removed,
	saidAt,
	saysAway,
	tid,
	toDb,
	type Rec,
	uriOf,
	uriOfId,
	yields
} from './records.ts';
import { TYPING_MODES, type Stroke } from '#lib/data/types.ts';
import scoreLexicon from '../../../lexicons/net/simcluster/score.json' with { type: 'json' };
import { tidTime } from './tid.ts';

/** A poll's votes without when they were cast: who, and for what. */
const who = (votes: { by: string; picks: number[] }[]) =>
	votes.map(({ by, picks }) => ({ by, picks }));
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

	it('reads back the time a key was made, and nothing from what is not a key', () => {
		expect(tidTime(tid(NOW + 5000))).toBe(NOW + 5000);
		// A TID made elsewhere, read as @atproto/common-web's TID class reads it: 2023-06-30T15:03:01.887007Z.
		expect(tidTime('3jzfcijpj2z2a')).toBe(1688137381887.007);
		expect(tidTime('0000000001')).toBeNull();
		expect(tidTime('zzzzzzzzzzzzz')).toBeNull();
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
		expect(make.message('hi', NOW, 'polls')?.record).toEqual({
			$type: COLLECTIONS.message,
			text: 'hi',
			channel: 'polls',
			createdAt: iso(NOW)
		});
		expect(make.message('hi', NOW, 'chat')?.record).not.toHaveProperty('channel');
		expect(make.message('yes', NOW, 'polls', `${ADA}/3abc`)?.record).toEqual({
			$type: COLLECTIONS.message,
			text: 'yes',
			channel: 'polls',
			parent: uriOf(ADA, COLLECTIONS.message, '3abc'),
			createdAt: iso(NOW)
		});
		expect(make.message('hi', NOW)?.record).not.toHaveProperty('parent');
		expect(make.answer('rabbit-hole', 'moss', NOW)?.rkey).toBe('rabbit-hole');
		expect(make.presence('chat', NOW)?.rkey).toBe('self');
	});

	it('refuses what does not fit', () => {
		expect(make.message('x'.repeat(2001), NOW)).toBeNull();
		expect(make.reply('not-an-id', 'hi', NOW)).toBeNull();
		expect(make.message('hi', NOW, 'chat', 'not-an-id')).toBeNull();
		expect(make.score('circle', 100.1, NOW)).toBeNull();
		expect(make.score('reaction', Number.NaN, NOW)).toBeNull();
	});

	it('keeps circle scores in tenths of a percent', () => {
		expect(make.score('circle', 87.34, NOW)?.record.value).toBe(873);
		expect(make.score('reaction', 211.6, NOW)?.record.value).toBe(212);
	});

	it('keeps the other games in whole units, within their ranges', () => {
		expect(make.score('seconds', 0, NOW)?.record.value).toBe(0);
		expect(make.score('seconds', 123.4, NOW)?.record.value).toBe(123);
		expect(make.score('seconds', 60_001, NOW)).toBeNull();
		expect(make.score('numbers', 12, NOW)?.record.value).toBe(12);
		expect(make.score('numbers', 0, NOW)).toBeNull();
		expect(make.score('numbers', 101, NOW)).toBeNull();
		expect(make.score('targets', 456.7, NOW)?.record.value).toBe(457);
		expect(make.score('targets', 10_001, NOW)).toBeNull();
		expect(make.score('typing', 87.6, NOW)?.record.value).toBe(88);
		expect(make.score('typing', 0.4, NOW)).toBeNull();
		expect(make.score('typing', 401, NOW)).toBeNull();
	});

	it('writes how Typing speed was played, and nothing of the kind for the others', () => {
		for (const mode of TYPING_MODES) {
			expect(make.score('typing', 50, NOW, mode)?.record.mode).toBe(mode);
		}
		expect(make.score('typing', 50, NOW)?.record).not.toHaveProperty('mode');
		expect(make.score('circle', 50, NOW, 'words')?.record).not.toHaveProperty('mode');
	});

	it('names every mode in the lexicon', () => {
		const { mode } = scoreLexicon.defs.main.record.properties;
		expect(mode.knownValues).toEqual([...TYPING_MODES]);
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
		expect(db.replies.map((r) => [r.thread, r.body])).toEqual([[threadId, 'Hi Ada']]);
	});

	describe('replies to replies', () => {
		const thread = rec(ADA, make.thread('Hello', 'Body', NOW - 9000));
		const threadId = idOf(ADA, thread.rkey);
		const first = rec(BO, make.reply(threadId, 'Hi Ada', NOW - 8000));
		const firstId = idOf(BO, first.rkey);

		it('writes the reply answered as a space URI, and reads it back as its id', () => {
			const write = make.reply(threadId, 'Hi Bo', NOW - 7000, firstId);
			expect(write?.record.parent).toBe(uriOf(BO, COLLECTIONS.reply, first.rkey));
			const db = toDb([thread, first, rec(ADA, write)], names, NOW);
			expect(db.replies.map((r) => [r.body, r.parent])).toEqual([
				['Hi Ada', null],
				['Hi Bo', firstId]
			]);
		});

		it('writes no parent for a reply to the thread, and refuses a parent that is not an id', () => {
			expect(make.reply(threadId, 'Hi', NOW)?.record).not.toHaveProperty('parent');
			expect(make.reply(threadId, 'Hi', NOW, 'no-slash')).toBeNull();
		});

		it('keeps naming a parent that is gone, so the replies under it stay together', () => {
			const orphan = rec(ADA, make.reply(threadId, 'Still here', NOW - 7000, idOf(BO, 'gone')));
			const db = toDb([thread, orphan], names, NOW);
			expect(db.replies[0].parent).toBe(idOf(BO, 'gone'));
		});

		it('keeps naming a parent the group took down', () => {
			const answer = rec(ADA, make.reply(threadId, 'Answer', NOW - 7000, firstId));
			const label: Rec = {
				repo: GROUP.did,
				collection: 'com.atproto.label.record',
				rkey: 'l1',
				value: {
					$type: 'com.atproto.label.record',
					uri: uriOf(BO, COLLECTIONS.reply, first.rkey),
					val: '!takedown'
				}
			};
			const db = toDb([thread, first, answer, label], names, NOW);
			expect(db.replies.map((r) => [r.body, r.parent])).toEqual([['Answer', firstId]]);
		});

		it('answers the thread instead when the parent is in another thread, or is a poll comment', () => {
			const other = rec(BO, make.thread('Other', 'Elsewhere', NOW - 9000));
			const there = rec(BO, make.reply(idOf(BO, other.rkey), 'There', NOW - 8000));
			const poll = rec(BO, make.poll('Tea?', ['Yes', 'No'], 'voters', null, NOW - 9000));
			const comment = rec(BO, make.comment(idOf(BO, poll.rkey), 'Tea', NOW - 8000));
			const across = rec(ADA, make.reply(threadId, 'Across', NOW - 7000, idOf(BO, there.rkey)));
			const atPoll = rec(ADA, make.reply(threadId, 'Poll', NOW - 6000, idOf(BO, comment.rkey)));
			const db = toDb([thread, other, there, poll, comment, across, atPoll], names, NOW);
			const parentOf = (body: string) => db.replies.find((r) => r.body === body)?.parent;
			expect(parentOf('Across')).toBeNull();
			expect(parentOf('Poll')).toBeNull();
		});

		it('answers the thread instead when a reply names itself, or names something not a reply', () => {
			const self: Rec = {
				repo: ADA,
				collection: COLLECTIONS.reply,
				rkey: '3selfselfself2',
				value: {
					$type: COLLECTIONS.reply,
					thread: uriOf(ADA, COLLECTIONS.thread, thread.rkey),
					parent: uriOf(ADA, COLLECTIONS.reply, '3selfselfself2'),
					body: 'Me',
					createdAt: iso(NOW - 5000)
				}
			};
			const odd = rec(ADA, make.reply(threadId, 'Odd', NOW - 4000));
			(odd.value as Record<string, unknown>).parent = uriOf(ADA, COLLECTIONS.thread, thread.rkey);
			const db = toDb([thread, self, odd], names, NOW);
			expect(db.replies.map((r) => [r.body, r.parent])).toEqual([
				['Me', null],
				['Odd', null]
			]);
		});
	});

	it('shows nothing of the Lab, which has closed', () => {
		const project: Rec = {
			repo: ADA,
			collection: COLLECTIONS.experiment,
			rkey: tid(NOW - 9000),
			value: {
				$type: COLLECTIONS.experiment,
				title: 'Toy',
				url: 'https://example.com/toy',
				createdAt: iso(NOW - 9000)
			}
		};
		const subject = uriOf(ADA, COLLECTIONS.experiment, project.rkey);
		const vote = (emoji?: string): Rec => ({
			repo: BO,
			collection: COLLECTIONS.vote,
			rkey: tid(NOW - (emoji ? 1000 : 2000)),
			value: {
				$type: COLLECTIONS.vote,
				subject,
				...(emoji ? { emoji } : {}),
				createdAt: iso(NOW - 1000)
			}
		});
		expect(toDb([project, vote(), vote('🎉')], names, NOW)).toEqual(toDb([], names, NOW));
		// They are still read, for saying what one that was reported is.
		expect(check(project)?.kind).toBe('experiment');
		expect(check(vote())?.kind).toBe('vote');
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
		const seconds = rec(ADA, make.score('seconds', 48, NOW));
		const numbers = rec(BO, make.score('numbers', 9, NOW));
		const targets = rec(ADA, make.score('targets', 431, NOW));
		const typing = rec(BO, make.score('typing', 72, NOW));
		const raw = (game: string, value: number): Rec => ({
			repo: BO,
			collection: COLLECTIONS.score,
			rkey: tid(NOW),
			value: { $type: COLLECTIONS.score, game, value, createdAt: iso(NOW) }
		});
		const db = toDb(
			[
				circle,
				reaction,
				silly,
				seconds,
				numbers,
				targets,
				typing,
				raw('numbers', 500),
				raw('targets', 0),
				raw('typing', 900),
				raw('pinball', 10)
			],
			names,
			NOW
		);
		// Scores written at the same moment come in the order of whose they are; the order is not the point here.
		expect(db.scores.map((s) => [s.game, s.value]).sort()).toEqual([
			['circle', 91.2],
			['numbers', 9],
			['reaction', 240],
			['seconds', 48],
			['targets', 431],
			['typing', 72]
		]);
	});

	it('keeps how Typing speed was played, and takes a score with no mode as Words', () => {
		const raw = (rkey: string, more: object): Rec => ({
			repo: BO,
			collection: COLLECTIONS.score,
			rkey,
			value: {
				$type: COLLECTIONS.score,
				game: 'typing',
				value: 50,
				createdAt: iso(NOW),
				...more
			}
		});
		const db = toDb(
			[
				rec(ADA, make.score('typing', 61, NOW, 'sentences')),
				raw('old', {}),
				// A mode there isn't, a mode that isn't a word, and a mode on a game that has none.
				raw('odd', { mode: 'backwards' }),
				raw('bad', { mode: 7 }),
				raw('circle', { game: 'circle', mode: 'words' })
			],
			names,
			NOW
		);
		expect(db.scores.map((s) => [s.game, s.mode, s.value]).sort()).toEqual([
			['circle', undefined, 5],
			['typing', 'sentences', 61],
			['typing', 'words', 50]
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

	it('puts each line in its room’s channel, and a line naming none in the chat’s own', () => {
		const old = rec(ADA, make.message('from before channels', NOW - 3000));
		const polls = rec(BO, make.message('in the polls', NOW - 2000, 'polls'));
		const named = rec(ADA, make.message('named chat', NOW - 1000, 'chat'));
		const db = toDb([old, polls, named], names, NOW);
		expect(db.messages.map((m) => [m.text, m.channel])).toEqual([
			['from before channels', 'chat'],
			['in the polls', 'polls'],
			['named chat', 'chat']
		]);
	});

	it('leaves out a line for a channel this site has no room for', () => {
		const line = rec(ADA, make.message('hi', NOW - 1000));
		const elsewhere: Rec = {
			...line,
			rkey: 'other',
			value: { ...(line.value as object), channel: 'garden' }
		};
		expect(toDb([line, elsewhere], names, NOW).messages.map((m) => m.text)).toEqual(['hi']);
	});

	it('reads a reply to a line, and keeps naming a line that is gone', () => {
		const first = rec(ADA, make.message('tea or coffee?', NOW - 3000));
		const firstId = idOf(ADA, first.rkey);
		const answer = rec(BO, make.message('tea', NOW - 2000, 'chat', firstId));
		const toGone = rec(BO, make.message('what was that?', NOW - 1000, 'chat', `${ADA}/3gone`));
		const db = toDb([first, answer, toGone], names, NOW);
		expect(db.messages.map((m) => [m.text, m.parent])).toEqual([
			['tea or coffee?', undefined],
			['tea', firstId],
			['what was that?', `${ADA}/3gone`]
		]);
	});

	it('takes a reply to a line in another channel, to itself or to something else as no reply', () => {
		const inPolls = rec(ADA, make.message('in the polls', NOW - 3000, 'polls'));
		const across = rec(
			BO,
			make.message('from the chat', NOW - 2000, 'chat', idOf(ADA, inPolls.rkey))
		);
		const self = rec(BO, make.message('me', NOW - 1500));
		const toSelf: Rec = {
			...self,
			value: { ...(self.value as object), parent: uriOf(BO, COLLECTIONS.message, self.rkey) }
		};
		const thread = rec(ADA, make.thread('Tea', 'Which?', NOW - 4000));
		const toThread: Rec = {
			...rec(BO, make.message('a thread', NOW - 1000)),
			rkey: 'tothread',
			value: {
				...(make.message('a thread', NOW - 1000)!.record as object),
				parent: uriOf(ADA, COLLECTIONS.thread, thread.rkey)
			}
		};
		const db = toDb([inPolls, across, toSelf, thread, toThread], names, NOW);
		expect(db.messages.map((m) => [m.text, m.parent])).toEqual([
			['in the polls', undefined],
			['from the chat', undefined],
			['me', undefined],
			['a thread', undefined]
		]);
	});

	it('keeps the newest 400 of each channel, so a busy one does not push out a quiet one', () => {
		const quiet = rec(BO, make.message('quiet', NOW - 500_000, 'arcade'));
		const busy = Array.from({ length: 410 }, (_, i) =>
			rec(ADA, make.message(`line ${i}`, NOW - (410 - i) * 1000))
		);
		const db = toDb([quiet, ...busy], names, NOW);
		expect(db.messages).toHaveLength(401);
		expect(db.messages[0].text).toBe('quiet');
		expect(db.messages[1].text).toBe('line 10');
	});
});

describe('reactions', () => {
	const message = rec(ADA, make.message('Morning', NOW - 9000));
	const line = idOf(ADA, message.rkey);
	const thread = rec(BO, make.thread('Tea', 'Which?', NOW - 9000));
	const threadId = idOf(BO, thread.rkey);
	const react = (
		repo: string,
		on: 'message' | 'thread' | 'reply',
		id: string,
		emoji: string,
		at: number
	) => rec(repo, make.reaction(on, id, emoji, at));

	it('writes a reaction as a vote with an emoji, and refuses what is not one emoji', () => {
		const write = make.reaction('message', line, '🎉', NOW);
		expect(write?.collection).toBe(COLLECTIONS.vote);
		expect(write?.record).toEqual({
			$type: COLLECTIONS.vote,
			subject: uriOf(ADA, COLLECTIONS.message, message.rkey),
			emoji: '🎉',
			createdAt: iso(NOW)
		});
		expect(make.reaction('message', line, 'yay', NOW)).toBeNull();
		expect(make.reaction('message', line, '🎉🎉', NOW)).toBeNull();
		expect(make.reaction('message', 'nonsense', '🎉', NOW)).toBeNull();
	});

	it('reads reactions on chat lines and threads, once a member an emoji', () => {
		const db = toDb(
			[
				message,
				thread,
				react(BO, 'message', line, '👍', NOW - 5000),
				react(BO, 'message', line, '👍', NOW - 4000),
				react(ADA, 'message', line, '👍', NOW - 3000),
				react(ADA, 'thread', threadId, '\u2764', NOW - 2000)
			],
			names,
			NOW
		);
		expect(db.reactions.map(({ on, subject, emoji, by }) => ({ on, subject, emoji, by }))).toEqual([
			{ on: 'message', subject: line, emoji: '👍', by: BO },
			{ on: 'message', subject: line, emoji: '👍', by: ADA },
			{ on: 'thread', subject: threadId, emoji: '\u2764\uFE0F', by: ADA }
		]);
	});

	it('leaves out reactions on what is gone', () => {
		const onGone = react(BO, 'message', idOf(ADA, tid(NOW - 50_000)), '👍', NOW - 1000);
		expect(toDb([onGone], names, NOW).reactions).toEqual([]);
	});

	it('leaves out an emoji that is not one', () => {
		const odd: Rec = {
			repo: BO,
			collection: COLLECTIONS.vote,
			rkey: tid(NOW - 1000),
			value: {
				$type: COLLECTIONS.vote,
				subject: uriOf(ADA, COLLECTIONS.message, message.rkey),
				emoji: 'x',
				createdAt: iso(NOW - 1000)
			}
		};
		expect(toDb([message, odd], names, NOW).reactions).toEqual([]);
	});

	it('finds a member’s reactions with one emoji, to take them back', () => {
		const subject = uriOf(ADA, COLLECTIONS.message, message.rkey);
		const mine = [
			react(BO, 'message', line, '👍', NOW - 5000),
			react(BO, 'message', line, '🎉', NOW - 4000),
			react(BO, 'message', line, '👍', NOW - 3000),
			react(ADA, 'message', line, '👍', NOW - 2000)
		];
		expect(reactionKeys(mine, BO, subject, '👍')).toEqual([mine[0].rkey, mine[2].rkey].sort());
		expect(reactionKeys(mine, BO, subject, '😢')).toEqual([]);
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

	it('lets a label lapse at its expiry', () => {
		const lapsing = (exp: number): Rec => {
			const base = label(GROUP.did, '!hide');
			return { ...base, value: { ...(base.value as object), exp: iso(exp) } };
		};
		expect(toDb([message, lapsing(NOW + 60_000)], names, NOW).messages).toEqual([]);
		expect(toDb([message, lapsing(NOW)], names, NOW).messages).toHaveLength(1);
		expect(removed([lapsing(NOW - 1)], NOW)).toEqual(new Set());
		// Until it lapses, that is when what shows next changes; a pin that lapses changes nothing.
		expect(nextChange([message, lapsing(NOW + 60_000)], NOW)).toBe(NOW + 60_000);
		expect(nextChange([message, lapsing(NOW + 60_000)], NOW + 60_000)).toBe(Infinity);
		const pin = { ...label(GROUP.did, 'pin') };
		pin.value = { ...(pin.value as object), exp: iso(NOW + 60_000) };
		expect(nextChange([message, pin, label(GROUP.did, '!hide')], NOW)).toBe(Infinity);
	});

	it('lists the group’s labels with the key that takes each back, oldest first', () => {
		const later = {
			...label(GROUP.did, '!hide'),
			value: {
				$type: 'com.atproto.label.record',
				uri,
				val: '!hide',
				cts: iso(NOW - 1000),
				cid: 'bafyfake'
			}
		};
		const earlier = { ...label(GROUP.did, 'spoiler'), rkey: 'aaa' };
		(earlier.value as Record<string, unknown>).cts = iso(NOW - 5000);
		const theirs = label(ADA, '!hide');
		const broken: Rec = { ...label(GROUP.did, '!hide'), value: { $type: LABEL, val: '!hide' } };
		expect(labelsOf([later, theirs, earlier, broken], NOW)).toEqual([
			{ rkey: 'aaa', uri, val: 'spoiler', at: NOW - 5000 },
			{ rkey: later.rkey, uri, val: '!hide', at: NOW - 1000, cid: 'bafyfake' }
		]);
	});

	it('writes a label the way it reads one', () => {
		const record = labelRecord(uri, '!hide', NOW);
		expect(record).toEqual({ $type: LABEL, uri, val: '!hide', cts: iso(NOW) });
		const written: Rec = { repo: GROUP.did, collection: LABEL, rkey: tid(NOW), value: record };
		expect(removed([written], NOW)).toEqual(new Set([uri]));
		expect(labelRecord(uri, '!hide', NOW, 'bafyx').cid).toBe('bafyx');
	});

	it('writes an expiry when there is one, and reads it back', () => {
		const record = labelRecord(uri, 'pin', NOW, undefined, NOW + 3_600_000);
		expect(record.exp).toBe(iso(NOW + 3_600_000));
		expect(labelRecord(uri, 'pin', NOW, undefined, null)).not.toHaveProperty('exp');
		expect(labelRecord(uri, 'pin', NOW, undefined, Number.NaN)).not.toHaveProperty('exp');
		const written: Rec = { repo: GROUP.did, collection: LABEL, rkey: tid(NOW), value: record };
		expect(labelsOf([written], NOW)[0].expires).toBe(NOW + 3_600_000);
		expect(labelsOf([written], NOW + 3_600_000)).toEqual([]);
	});

	it('does not take a pinned thing out of the rooms', () => {
		expect(toDb([message, label(GROUP.did, 'pin')], names, NOW).messages).toHaveLength(1);
	});
});

describe('presenceOf', () => {
	it('lists who has said lately where they are', () => {
		const recent = rec(ADA, make.presence('chat', NOW - 30_000));
		const old = rec(BO, make.presence('polls', NOW - PRESENCE_WINDOW - 1));
		expect(presenceOf([recent, old], NOW)).toEqual([
			{ did: ADA, place: 'chat', at: NOW - 30_000, status: null, away: null, pokes: true }
		]);
	});

	it('carries a status, and drops it once its time is up', () => {
		const status = { emoji: '🎧', text: 'Listening to records', until: NOW + 60_000 };
		const write = make.presence('listening', NOW - 30_000, status);
		expect(write?.record.status).toEqual({
			emoji: '🎧',
			text: 'Listening to records',
			until: iso(NOW + 60_000)
		});
		expect(presenceOf([rec(ADA, write)], NOW)[0].status).toEqual(status);
		expect(presenceOf([rec(ADA, write)], NOW + 60_000)[0]).toMatchObject({
			place: 'listening',
			status: null
		});
	});

	it('writes no status once its time is up, and none for good without a time', () => {
		const gone = { emoji: '🎧', text: 'Out', until: NOW };
		expect(make.presence('chat', NOW, gone)?.record.status).toBeUndefined();
		const always = { emoji: '🌴', text: '', until: null };
		expect(make.presence('chat', NOW, always)?.record.status).toEqual({ emoji: '🌴' });
	});

	it('still shows someone whose status is not one', () => {
		const bad: Rec = {
			...rec(ADA, make.presence('chat', NOW)),
			value: {
				$type: COLLECTIONS.presence,
				place: 'chat',
				status: { emoji: 'not an emoji at all', text: 'x'.repeat(200) },
				updatedAt: iso(NOW)
			}
		};
		const odd: Rec = {
			...rec(BO, make.presence('polls', NOW)),
			value: {
				$type: COLLECTIONS.presence,
				place: 'polls',
				status: { emoji: 'a' },
				updatedAt: iso(NOW)
			}
		};
		expect(presenceOf([bad, odd], NOW)).toEqual([
			{ did: ADA, place: 'chat', at: NOW, status: null, away: null, pokes: true },
			{ did: BO, place: 'polls', at: NOW, status: null, away: null, pokes: true }
		]);
	});

	it('ignores places that are not on the floor, and clocks far ahead', () => {
		const nowhere: Rec = {
			...rec(ADA, make.presence('chat', NOW)),
			value: { $type: COLLECTIONS.presence, place: 'roof', updatedAt: iso(NOW) }
		};
		const ahead = rec(BO, make.presence('chat', NOW + 5 * 60_000));
		expect(presenceOf([nowhere, ahead], NOW)).toEqual([]);
	});

	describe('looking elsewhere', () => {
		const M = 60_000;

		it('says since when someone has had the site open without looking at it', () => {
			const write = make.presence('chat', NOW - 30_000, null, { awaySince: NOW - 10 * M });
			expect(write?.record.awaySince).toBe(iso(NOW - 10 * M));
			expect(presenceOf([rec(ADA, write)], NOW)).toEqual([
				{
					did: ADA,
					place: 'chat',
					at: NOW - 30_000,
					status: null,
					away: NOW - 10 * M,
					pokes: true
				}
			]);
			// Looking at it, nothing is written.
			expect(make.presence('chat', NOW)?.record).not.toHaveProperty('awaySince');
			expect(make.presence('chat', NOW, null, { awaySince: null })?.record).not.toHaveProperty(
				'awaySince'
			);
		});

		it('never says someone looked away later than they said so', () => {
			const write = make.presence('chat', NOW - 30_000, null, { awaySince: NOW + 5 * M });
			expect(write?.record.awaySince).toBe(iso(NOW - 30_000));
			const late: Rec = {
				...rec(ADA, make.presence('chat', NOW - 30_000)),
				value: {
					$type: COLLECTIONS.presence,
					place: 'chat',
					awaySince: iso(NOW + 60 * M),
					updatedAt: iso(NOW - 30_000)
				}
			};
			expect(presenceOf([late], NOW)[0].away).toBe(NOW - 30_000);
		});

		it('is gone as soon as anyone else once the tab stops saying so', () => {
			const write = make.presence('chat', NOW - PRESENCE_WINDOW - 1, null, {
				awaySince: NOW - 10 * M
			});
			expect(presenceOf([rec(ADA, write)], NOW)).toEqual([]);
		});

		it('does not believe a tab that says so for longer than the site would', () => {
			const within = make.presence('chat', NOW - 30_000, null, { awaySince: NOW - LINGER_MS });
			expect(presenceOf([rec(ADA, within)], NOW)).toHaveLength(1);
			const past = make.presence('chat', NOW - 30_000, null, {
				awaySince: NOW - LINGER_MS - PRESENCE_WINDOW - 1
			});
			expect(presenceOf([rec(ADA, past)], NOW)).toEqual([]);
		});

		it('refuses a record whose away time is no time, as it does any that does not fit', () => {
			const odd: Rec = {
				...rec(ADA, make.presence('chat', NOW)),
				value: {
					$type: COLLECTIONS.presence,
					place: 'chat',
					awaySince: 'a while',
					updatedAt: iso(NOW)
				}
			};
			expect(presenceOf([odd], NOW)).toEqual([]);
		});

		it('is still read by a copy of the site that knows nothing of a field in it', () => {
			// A tab left open from before `awaySince` reads these records with the lexicon it has:
			// a field the lexicon does not name is let by, as this one from some later version is.
			const later: Rec = {
				...rec(ADA, make.presence('chat', NOW)),
				value: {
					$type: COLLECTIONS.presence,
					place: 'chat',
					somethingNew: iso(NOW),
					updatedAt: iso(NOW)
				}
			};
			expect(presenceOf([later], NOW)).toMatchObject([{ did: ADA, place: 'chat' }]);
		});

		it('tells a record that says so from one that does not, and when it was written', () => {
			const away = rec(ADA, make.presence('chat', NOW, null, { awaySince: NOW - M }));
			const looking = rec(ADA, make.presence('chat', NOW - 1000));
			expect(saysAway(away)).toBe(true);
			expect(saysAway(looking)).toBe(false);
			expect(saysAway(null)).toBe(false);
			expect(saysAway(rec(ADA, make.message('hello', NOW)))).toBe(false);
			expect(saidAt(away)).toBe(iso(NOW));
			expect(saidAt(looking)).toBe(iso(NOW - 1000));
			expect(saidAt(undefined)).toBeNull();
		});
	});

	describe('a member with more than one tab open', () => {
		const M = 60_000;
		const mine = NOW - 10 * M;

		it('lets the tab being looked at speak, while its word is fresh', () => {
			const looking = rec(ADA, make.presence('chat', NOW - 30_000));
			expect(yields(looking, mine, NOW)).toBe(true);
			// Stale by the time the next word would be due: that tab has gone.
			const gone = rec(ADA, make.presence('chat', NOW - 3 * M));
			expect(yields(gone, mine, NOW)).toBe(false);
			expect(yields(null, mine, NOW)).toBe(false);
		});

		it('lets the tab put out of sight last speak for the others', () => {
			const later = rec(ADA, make.presence('polls', NOW - 30_000, null, { awaySince: NOW - M }));
			const earlier = rec(
				ADA,
				make.presence('polls', NOW - 30_000, null, { awaySince: NOW - 20 * M })
			);
			expect(yields(later, mine, NOW)).toBe(true);
			expect(yields(earlier, mine, NOW)).toBe(false);
			// Two put away at the same moment both speak, which is one record either way.
			const same = rec(ADA, make.presence('polls', NOW - 30_000, null, { awaySince: mine }));
			expect(yields(same, mine, NOW)).toBe(false);
		});

		it('gives way to nothing that is not a word about where they are, or is dated ahead', () => {
			expect(yields(rec(ADA, make.message('hello', NOW)), mine, NOW)).toBe(false);
			const ahead = rec(ADA, make.presence('chat', NOW + 5 * M));
			expect(yields(ahead, mine, NOW)).toBe(false);
		});
	});

	describe('pokes', () => {
		const where = (did: string) => uriOf(did, COLLECTIONS.presence, 'self');

		it('says whether someone can be poked', () => {
			const shut = make.presence('chat', NOW, null, { noPokes: true });
			expect(shut?.record.noPokes).toBe(true);
			expect(presenceOf([rec(ADA, shut)], NOW)[0].pokes).toBe(false);
			const open = make.presence('chat', NOW, null, { noPokes: false });
			expect(open?.record).not.toHaveProperty('noPokes');
			expect(presenceOf([rec(ADA, open)], NOW)[0].pokes).toBe(true);
		});

		it('writes a poke as the pointing hand on where someone is', () => {
			const write = make.poke(BO, NOW);
			expect(write?.collection).toBe(COLLECTIONS.vote);
			expect(write?.record).toEqual({
				$type: COLLECTIONS.vote,
				subject: where(BO),
				emoji: '👉',
				createdAt: iso(NOW)
			});
		});

		it('reads pokes, oldest first, and counts them as no reaction to anything', () => {
			const first = rec(ADA, make.poke(BO, NOW - 2000));
			const second = rec(BO, make.poke(ADA, NOW - 1000));
			const db = toDb([second, first], names, NOW);
			expect(db.pokes).toEqual([
				{ id: idOf(ADA, first.rkey), by: ADA, to: BO, at: NOW - 2000 },
				{ id: idOf(BO, second.rkey), by: BO, to: ADA, at: NOW - 1000 }
			]);
			expect(db.reactions).toEqual([]);
		});

		it('finds the pokes someone holds of another, to take back when they poke again', () => {
			const first = rec(ADA, make.poke(BO, NOW - 2000));
			const other = rec(ADA, make.poke('did:plc:cy', NOW - 1000));
			expect(reactionKeys([first, other], ADA, where(BO), '👉')).toEqual([first.rkey]);
		});

		it('takes no poke of oneself, none with another emoji, and none on another record of theirs', () => {
			const vote = (repo: string, subject: string, emoji: string): Rec => ({
				repo,
				collection: COLLECTIONS.vote,
				rkey: tid(NOW - 1000),
				value: { $type: COLLECTIONS.vote, subject, emoji, createdAt: iso(NOW - 1000) }
			});
			const db = toDb(
				[
					rec(ADA, make.poke(ADA, NOW - 1000)),
					vote(ADA, where(BO), '👍'),
					vote(ADA, uriOf(BO, COLLECTIONS.presence, 'other'), '👉')
				],
				names,
				NOW
			);
			expect(db.pokes).toEqual([]);
			expect(db.reactions).toEqual([]);
		});

		it('takes no poke dated ahead, which would be new every time it was read', () => {
			const ahead = rec(ADA, make.poke(BO, NOW + 5 * 60_000));
			expect(toDb([ahead], names, NOW).pokes).toEqual([]);
			// A clock a little fast is let off, and its poke reads as made now.
			const fast = rec(ADA, make.poke(BO, NOW + 30_000));
			expect(toDb([fast], names, NOW).pokes).toMatchObject([{ by: ADA, to: BO, at: NOW }]);
		});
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

	it('says when a drawing dated ahead is due, the soonest first', () => {
		const drawing = (at: number) => rec(BO, make.drawing([marker([1, 1])], at));
		const minute = 60_000;
		const recs = [drawing(NOW + 9 * minute), drawing(NOW + 3 * minute), drawing(NOW - minute)];
		const soonest = nextChange(recs, NOW);
		expect(soonest).toBe(NOW + 2 * minute);
		expect(toDb(recs, names, soonest - 1).drawings).toHaveLength(1);
		expect(toDb(recs, names, soonest).drawings).toHaveLength(2);
		expect(nextChange(recs, soonest)).toBe(NOW + 8 * minute);
		expect(nextChange(recs, NOW + 8 * minute)).toBe(Infinity);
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

describe('polls', () => {
	const CY = 'did:plc:cy';
	const poll = rec(
		ADA,
		make.poll('Tea or coffee?', ['Tea', 'Coffee', 'Neither'], 'voters', null, NOW - 60_000)
	);
	const pollId = idOf(ADA, poll.rkey);
	const pollUri = uriOfId(COLLECTIONS.poll, pollId)!;
	const one = (recs: Rec[]) => toDb(recs, names, NOW).polls[0];

	it('writes a poll that fits its lexicon, with an end only when it has one', () => {
		expect(poll.value).toEqual({
			$type: COLLECTIONS.poll,
			question: 'Tea or coffee?',
			options: ['Tea', 'Coffee', 'Neither'],
			results: 'voters',
			createdAt: iso(NOW - 60_000)
		});
		const timed = make.poll('Q', ['a', 'b'], 'everyone', NOW + 3_600_000, NOW);
		expect(timed?.record.closesAt).toBe(iso(NOW + 3_600_000));
	});

	it('refuses a poll with fewer than two answers or more than ten', () => {
		expect(make.poll('Q', ['only'], 'voters', null, NOW)).toBeNull();
		expect(
			make.poll(
				'Q',
				Array.from({ length: 11 }, (_, i) => `${i}`),
				'voters',
				null,
				NOW
			)
		).toBeNull();
		expect(make.poll('Q', ['a', 'x'.repeat(101)], 'voters', null, NOW)).toBeNull();
	});

	it('reads a poll back, and anything but "everyone" as "voters"', () => {
		expect(one([poll])).toMatchObject({
			id: pollId,
			question: 'Tea or coffee?',
			options: ['Tea', 'Coffee', 'Neither'],
			method: 'single',
			results: 'voters',
			closes: null,
			votes: []
		});
		const odd = { ...poll, value: { ...(poll.value as object), results: 'admins' } };
		expect(one([odd]).results).toBe('voters');
	});

	it('leaves out a poll with a blank answer', () => {
		const blank = { ...poll, value: { ...(poll.value as object), options: ['Tea', '  '] } };
		expect(toDb([blank], names, NOW).polls).toEqual([]);
	});

	it('counts one vote a member: their latest', () => {
		const ballots = [
			rec(BO, make.ballot(pollId, 0, NOW - 50_000)),
			rec(BO, make.ballot(pollId, 1, NOW - 40_000)),
			rec(ADA, make.ballot(pollId, 2, NOW - 30_000))
		];
		expect(who(one([poll, ...ballots]).votes)).toEqual([
			{ by: BO, picks: [1] },
			{ by: ADA, picks: [2] }
		]);
		// When each counted vote was cast, for the notifications.
		expect(one([poll, ...ballots]).votes.map((v) => v.at)).toEqual([NOW - 40_000, NOW - 30_000]);
		expect(ballotKeys(ballots, BO, pollUri)).toEqual([ballots[0].rkey, ballots[1].rkey].sort());
		expect(ballotKeys(ballots, CY, pollUri)).toEqual([]);
	});

	it('changes a vote when a ballot is written again under its key', () => {
		const first = make.ballot(pollId, 0, NOW - 50_000)!;
		const again = make.ballot(pollId, 2, NOW - 10_000, first.rkey)!;
		expect(again.rkey).toBe(first.rkey);
		expect(who(one([poll, rec(BO, again)]).votes)).toEqual([{ by: BO, picks: [2] }]);
	});

	it('does not count a ballot cast after the poll closed, nor for an answer it does not have', () => {
		const closed = rec(ADA, make.poll('Q', ['a', 'b'], 'voters', NOW - 20_000, NOW - 60_000));
		const id = idOf(ADA, closed.rkey);
		const ballots = [
			rec(BO, make.ballot(id, 0, NOW - 30_000)),
			// Bo changed their mind after it closed: the earlier vote still stands.
			rec(BO, make.ballot(id, 1, NOW - 10_000)),
			rec(CY, make.ballot(id, 1, NOW - 10_000)),
			rec(ADA, make.ballot(id, 5, NOW - 30_000))
		];
		const db = toDb([closed, ...ballots], names, NOW);
		expect(db.polls[0].closes).toBe(NOW - 20_000);
		expect(who(db.polls[0].votes)).toEqual([{ by: BO, picks: [0] }]);
	});

	it('refuses a ballot its lexicon would not take, or for no poll', () => {
		expect(make.ballot(pollId, 10, NOW)).toBeNull();
		expect(make.ballot(pollId, 1.5, NOW)).toBeNull();
		expect(make.ballot('not-an-id', 0, NOW)).toBeNull();
		const stray = rec(BO, make.ballot(idOf(ADA, 'missing'), 0, NOW));
		expect(who(one([poll, stray]).votes)).toEqual([]);
	});

	it('writes how a poll is voted in only when it is not one answer each, and reads anything unknown as one', () => {
		const ranked = rec(ADA, make.poll('Q', ['a', 'b'], 'voters', null, NOW - 60_000, 'ranked'));
		expect((ranked.value as { method?: string }).method).toBe('ranked');
		expect(one([ranked]).method).toBe('ranked');
		const odd = { ...poll, value: { ...(poll.value as object), method: 'score' } };
		expect(one([odd]).method).toBe('single');
	});

	it('writes further answers after the first, and refuses one named twice', () => {
		expect(make.ballot(pollId, [2, 0, 1], NOW)?.record).toMatchObject({ choice: 2, more: [0, 1] });
		expect(make.ballot(pollId, [1], NOW)?.record).not.toHaveProperty('more');
		expect(make.ballot(pollId, [1, 1], NOW)).toBeNull();
		expect(make.ballot(pollId, [], NOW)).toBeNull();
	});

	it('counts the answers a poll can take: the first only in a single-answer poll, the rest once each', () => {
		const ranked = rec(
			ADA,
			make.poll('Q', ['a', 'b', 'c'], 'voters', null, NOW - 60_000, 'ranked')
		);
		const rankedId = idOf(ADA, ranked.rkey);
		// Written by another app: an answer twice, and one the poll does not have.
		const messy = (to: string): Rec => ({
			repo: BO,
			collection: COLLECTIONS.ballot,
			rkey: '3laaaaaaaaaaa',
			value: {
				$type: COLLECTIONS.ballot,
				poll: uriOfId(COLLECTIONS.poll, to),
				choice: 2,
				more: [0, 2, 7, 1],
				createdAt: iso(NOW - 1000)
			}
		});
		expect(who(one([ranked, messy(rankedId)]).votes)).toEqual([{ by: BO, picks: [2, 0, 1] }]);
		expect(who(one([poll, messy(pollId)]).votes)).toEqual([{ by: BO, picks: [2] }]);
	});

	it('keeps comments on a poll apart from the forum’s replies', () => {
		const comment = rec(BO, make.comment(pollId, 'Tea, always', NOW - 5000));
		const stray = rec(BO, make.comment(idOf(ADA, 'missing'), 'Hm', NOW - 5000));
		const db = toDb([poll, comment, stray], names, NOW);
		expect(comment.collection).toBe(COLLECTIONS.reply);
		expect(db.replies).toEqual([]);
		expect(db.comments.map((c) => [c.poll, c.body, c.by.name])).toEqual([
			[pollId, 'Tea, always', 'Bo']
		]);
	});

	it('takes a poll’s votes and comments with it when the group takes it down', () => {
		const label: Rec = {
			repo: GROUP.did,
			collection: 'com.atproto.label.record',
			rkey: '3l',
			value: { $type: 'com.atproto.label.record', uri: pollUri, val: '!takedown', cts: iso(NOW) }
		};
		const db = toDb(
			[
				poll,
				rec(BO, make.ballot(pollId, 0, NOW - 1000)),
				rec(BO, make.comment(pollId, 'x', NOW)),
				label
			],
			names,
			NOW
		);
		expect(db.polls).toEqual([]);
		expect(db.comments).toEqual([]);
	});
});

describe('icebreaker questions from members', () => {
	const question = rec(BO, make.question('What did you\nlearn this week?', NOW - 60_000));
	const questionId = idOf(BO, question.rkey);

	it('reads a member’s question as one line', () => {
		const db = toDb([question], names, NOW);
		expect(db.questions.map((q) => [q.id, q.text, q.by?.name])).toEqual([
			[questionId, 'What did you learn this week?', 'Bo']
		]);
	});

	it('keeps only questions whose key is a TID, so none can share a key with the site’s own', () => {
		const sly = { ...question, rkey: 'rabbit-hole' };
		expect(toDb([sly], names, NOW).questions).toEqual([]);
	});

	it('answers a member’s question under its key, naming it in full', () => {
		const answer = make.answer(questionId, 'Sourdough', NOW)!;
		expect(answer.rkey).toBe(question.rkey);
		expect(answer.record).toMatchObject({
			prompt: question.rkey,
			question: uriOfId(COLLECTIONS.question, questionId)
		});
		const db = toDb([question, rec(ADA, answer)], names, NOW);
		expect(db.answers.map((a) => [a.prompt, a.text])).toEqual([[questionId, 'Sourdough']]);
	});

	it('drops answers to a question that is gone, or that name another question than their key', () => {
		const answer = rec(ADA, make.answer(questionId, 'Sourdough', NOW));
		expect(toDb([answer], names, NOW).answers).toEqual([]);
		const crossed = {
			...answer,
			value: {
				...(answer.value as object),
				question: uriOfId(COLLECTIONS.question, idOf(BO, 'other'))
			}
		};
		expect(toDb([question, crossed], names, NOW).answers).toEqual([]);
	});

	it('still keeps answers to the site’s own questions', () => {
		const db = toDb([rec(ADA, make.answer('rabbit-hole', 'Moss', NOW))], names, NOW);
		expect(db.answers.map((a) => a.prompt)).toEqual(['rabbit-hole']);
	});
});

describe('replies and reactions on icebreaker answers', () => {
	const answer = rec(ADA, make.answer('rabbit-hole', 'Moss', NOW - 60_000));
	const answerId = idOf(ADA, answer.rkey);
	const answerUri = uriOf(ADA, COLLECTIONS.answer, answer.rkey);

	it('writes a reply to an answer as a reply that points at it', () => {
		const write = make.answerReply(answerId, 'Which moss?', NOW);
		expect(write?.collection).toBe(COLLECTIONS.reply);
		expect(write?.record).toEqual({
			$type: COLLECTIONS.reply,
			thread: answerUri,
			body: 'Which moss?',
			createdAt: iso(NOW)
		});
		expect(make.answerReply('nonsense', 'Hm', NOW)).toBeNull();
	});

	it('keeps replies to an answer apart from the forum’s replies and the polls’ comments', () => {
		const later = rec(ADA, make.answerReply(answerId, 'Sphagnum', NOW - 1000));
		const first = rec(BO, make.answerReply(answerId, 'Which moss?', NOW - 5000));
		const db = toDb([answer, later, first], names, NOW);
		expect(db.replies).toEqual([]);
		expect(db.comments).toEqual([]);
		expect(db.answerReplies.map((r) => [r.answer, r.body, r.by.name])).toEqual([
			[answerId, 'Which moss?', 'Bo'],
			[answerId, 'Sphagnum', 'Ada']
		]);
	});

	it('keeps the replies when an answer is changed, since it is kept under the same key', () => {
		const reply = rec(BO, make.answerReply(answerId, 'Which moss?', NOW - 5000));
		const changed = rec(ADA, make.answer('rabbit-hole', 'Moss, and lichen', NOW - 1000));
		expect(changed.rkey).toBe(answer.rkey);
		const db = toDb([changed, reply], names, NOW);
		expect(db.answers.map((a) => a.text)).toEqual(['Moss, and lichen']);
		expect(db.answerReplies.map((r) => r.body)).toEqual(['Which moss?']);
	});

	it('drops replies to an answer that is gone, or that the group hides', () => {
		const reply = rec(BO, make.answerReply(answerId, 'Which moss?', NOW - 5000));
		expect(toDb([reply], names, NOW).answerReplies).toEqual([]);
		const hide: Rec = {
			repo: GROUP.did,
			collection: 'com.atproto.label.record',
			rkey: '3l',
			value: { $type: 'com.atproto.label.record', uri: answerUri, val: '!hide', cts: iso(NOW) }
		};
		const db = toDb([answer, reply, hide], names, NOW);
		expect(db.answers).toEqual([]);
		expect(db.answerReplies).toEqual([]);
	});

	it('reads a reply to a reply under the same answer, as the forum does', () => {
		const first = rec(BO, make.answerReply(answerId, 'Which moss?', NOW - 5000));
		const firstId = idOf(BO, first.rkey);
		const write = make.answerReply(answerId, 'Sphagnum', NOW - 4000, firstId);
		expect(write?.record.parent).toBe(uriOf(BO, COLLECTIONS.reply, first.rkey));
		const db = toDb([answer, first, rec(ADA, write)], names, NOW);
		expect(db.answerReplies.map((r) => [r.body, r.parent])).toEqual([
			['Which moss?', null],
			['Sphagnum', firstId]
		]);
		expect(make.answerReply(answerId, 'Hm', NOW)?.record).not.toHaveProperty('parent');
		expect(make.answerReply(answerId, 'Hm', NOW, 'nonsense')).toBeNull();
	});

	it('keeps naming a parent that is gone, so the replies under it stay together', () => {
		const reply = rec(ADA, make.answerReply(answerId, 'Sphagnum', NOW - 4000, idOf(BO, 'gone')));
		expect(toDb([answer, reply], names, NOW).answerReplies[0].parent).toBe(idOf(BO, 'gone'));
	});

	it('answers the answer instead when the parent is under another answer, in the forum, or itself', () => {
		const other = rec(BO, make.answer('rabbit-hole', 'Lichen', NOW - 50_000));
		const otherId = idOf(BO, other.rkey);
		const there = rec(ADA, make.answerReply(otherId, 'Grey?', NOW - 6000));
		const thread = rec(BO, make.thread('Tea', 'Which?', NOW - 9000));
		const inForum = rec(ADA, make.reply(idOf(BO, thread.rkey), 'Green', NOW - 7000));
		const across = rec(BO, make.answerReply(answerId, 'Across', NOW - 3000, idOf(ADA, there.rkey)));
		const forum = rec(BO, make.answerReply(answerId, 'Forum', NOW - 2000, idOf(ADA, inForum.rkey)));
		const self: Rec = {
			repo: BO,
			collection: COLLECTIONS.reply,
			rkey: '3selfselfself2',
			value: {
				$type: COLLECTIONS.reply,
				thread: answerUri,
				parent: uriOf(BO, COLLECTIONS.reply, '3selfselfself2'),
				body: 'Self',
				createdAt: iso(NOW - 1000)
			}
		};
		const db = toDb([answer, other, there, thread, inForum, across, forum, self], names, NOW);
		const parentOf = (body: string) => db.answerReplies.find((r) => r.body === body)?.parent;
		expect(parentOf('Across')).toBeNull();
		expect(parentOf('Forum')).toBeNull();
		expect(parentOf('Self')).toBeNull();
	});

	it('does not let a forum reply answer a reply to an answer', () => {
		const thread = rec(BO, make.thread('Tea', 'Which?', NOW - 9000));
		const threadId = idOf(BO, thread.rkey);
		const reply = rec(BO, make.answerReply(answerId, 'Which moss?', NOW - 5000));
		const crossed = rec(ADA, make.reply(threadId, 'Over here', NOW - 1000, idOf(BO, reply.rkey)));
		const db = toDb([answer, thread, reply, crossed], names, NOW);
		expect(db.replies.map((r) => r.parent)).toEqual([null]);
	});

	it('reads reactions on an answer and on a reply to one, and drops them with the answer', () => {
		const reply = rec(BO, make.answerReply(answerId, 'Which moss?', NOW - 5000));
		const replyId = idOf(BO, reply.rkey);
		const onAnswer = rec(BO, make.reaction('answer', answerId, '🌱', NOW - 4000));
		const onReply = rec(ADA, make.reaction('reply', replyId, '😂', NOW - 3000));
		expect(onAnswer.value).toMatchObject({ subject: answerUri, emoji: '🌱' });
		const db = toDb([answer, reply, onAnswer, onReply], names, NOW);
		expect(db.reactions.map(({ on, subject, emoji, by }) => ({ on, subject, emoji, by }))).toEqual([
			{ on: 'answer', subject: answerId, emoji: '🌱', by: BO },
			{ on: 'reply', subject: replyId, emoji: '😂', by: ADA }
		]);
		expect(toDb([reply, onAnswer, onReply], names, NOW).reactions).toEqual([]);
	});
});
