import { describe, expect, it } from 'vitest';
import { blank } from '#lib/create/tape.ts';
import { rotation, dayOf } from '#lib/data/prompts.ts';
import { MAIN } from '#lib/talk/channels.ts';
import type { Db } from '#lib/data/types.ts';
import { groupNotes } from '#lib/notifications/group.ts';
import {
	blockPage,
	listBlockPage,
	memberPage,
	muteListPage,
	mutePage,
	readAll,
	sayVeiled,
	screen,
	sightOf,
	whyHidden,
	type Page,
	type Sight
} from './hidden.ts';

const ME = 'did:plc:me';
const YOU = { id: ME, name: 'You' };
const ADA = { id: 'did:plc:ada', name: 'Ada' };
const BO = { id: 'did:plc:bo', name: 'Bo' };

const NOW = Date.parse('2026-12-20T12:00:00Z');
const H = 3_600_000;

const LIST = 'at://did:plc:curator/app.bsky.graph.list/3kmod';

/** Bo is behind a block from me (one way or the other); Ada isn't. */
const blocked = (did: string): Sight => (did === BO.id ? 'block' : null);
/** Bo is someone I mute. */
const muted = (did: string): Sight => (did === BO.id ? 'mute' : null);
/** It isn't known yet whether there is a block with Bo. */
const waiting = (did: string): Sight => (did === BO.id ? 'wait' : null);

function rooms(): Db {
	return {
		v: 1,
		messages: [
			{ id: `${ADA.id}/m1`, by: ADA, text: 'hello', at: NOW - 3 * H, channel: MAIN },
			{ id: `${BO.id}/m2`, by: BO, text: 'hi', at: NOW - 2 * H, channel: MAIN },
			{ id: `${ME}/m3`, by: YOU, text: 'hey', at: NOW - H, channel: MAIN }
		],
		threads: [
			{ id: `${ADA.id}/t1`, title: 'Ada’s', body: 'a', by: ADA, at: NOW - 5 * H },
			{ id: `${BO.id}/t2`, title: 'Bo’s', body: 'b', by: BO, at: NOW - 5 * H }
		],
		replies: [
			// Bo answers Ada's thread, and Ada answers Bo's reply.
			{
				id: `${BO.id}/r1`,
				thread: `${ADA.id}/t1`,
				parent: null,
				body: 'x',
				by: BO,
				at: NOW - 4 * H
			},
			{
				id: `${ADA.id}/r2`,
				thread: `${ADA.id}/t1`,
				parent: `${BO.id}/r1`,
				body: 'y',
				by: ADA,
				at: NOW - 3 * H
			},
			// Ada answers Bo's thread.
			{
				id: `${ADA.id}/r3`,
				thread: `${BO.id}/t2`,
				parent: null,
				body: 'z',
				by: ADA,
				at: NOW - 3 * H
			}
		],
		scores: [
			{ id: `${ADA.id}/s1`, game: 'circle', value: 90, by: ADA, at: NOW - H },
			{ id: `${BO.id}/s2`, game: 'circle', value: 95, by: BO, at: NOW - H }
		],
		answers: [
			{ id: `${ADA.id}/a1`, prompt: 'p1', text: 'a', by: ADA, at: NOW - H },
			{ id: `${BO.id}/a2`, prompt: 'p1', text: 'b', by: BO, at: NOW - H },
			{ id: `${ME}/a3`, prompt: 'p1', text: 'c', by: YOU, at: NOW - H }
		],
		answerReplies: [
			// Bo replies under my answer, and Ada under Bo's.
			{
				id: `${BO.id}/ar1`,
				answer: `${ME}/a3`,
				parent: null,
				body: 'nice',
				by: BO,
				at: NOW - H / 2
			},
			{
				id: `${ADA.id}/ar2`,
				answer: `${BO.id}/a2`,
				parent: null,
				body: 'same',
				by: ADA,
				at: NOW - H / 2
			}
		],
		questions: [
			{ id: `${ADA.id}/q1`, text: 'First?', by: ADA, at: NOW - 30 * 24 * H },
			{ id: `${BO.id}/q2`, text: 'Second?', by: BO, at: NOW - 30 * 24 * H + 1 },
			{ id: `${ADA.id}/q3`, text: 'Third?', by: ADA, at: NOW - 30 * 24 * H + 2 }
		],
		polls: [
			{
				id: `${ME}/p1`,
				question: 'Tea or coffee?',
				options: ['Tea', 'Coffee'],
				method: 'single',
				results: 'everyone',
				closes: null,
				by: YOU,
				at: NOW - 10 * H,
				votes: [
					{ by: ADA.id, picks: [0], at: NOW - 2 * H },
					{ by: BO.id, picks: [1], at: NOW - H }
				]
			},
			{
				id: `${BO.id}/p2`,
				question: 'Bo asks',
				options: ['Yes', 'No'],
				method: 'single',
				results: 'everyone',
				closes: null,
				by: BO,
				at: NOW - 10 * H,
				votes: []
			}
		],
		comments: [
			{ id: `${BO.id}/c1`, poll: `${ME}/p1`, body: 'tea!', by: BO, at: NOW - H },
			{ id: `${ADA.id}/c2`, poll: `${BO.id}/p2`, body: 'no', by: ADA, at: NOW - H }
		],
		drawings: [
			{ id: `${BO.id}/d1`, by: BO, at: NOW - H, strokes: [] },
			{ id: `${ADA.id}/d2`, by: ADA, at: NOW - H, strokes: [] }
		],
		notes: [
			{ id: `${BO.id}/n1`, by: BO, text: 'note', x: 0, y: 0, color: 'data-1', at: NOW, moved: NOW }
		],
		tapes: [
			{ id: `${BO.id}/t1`, by: BO, at: NOW, changed: NOW, tape: blank('t1', NOW), from: null },
			{
				id: `${ADA.id}/t2`,
				by: ADA,
				at: NOW,
				changed: NOW,
				tape: blank('t2', NOW),
				from: `${BO.id}/t1`
			}
		],
		reactions: [
			{ id: `${ADA.id}/v1`, on: 'message', subject: `${ME}/m3`, emoji: '👍', by: ADA.id, at: NOW },
			{ id: `${BO.id}/v2`, on: 'message', subject: `${ME}/m3`, emoji: '👍', by: BO.id, at: NOW }
		]
	};
}

describe('whyHidden', () => {
	it('hides someone the member blocks, or who blocks them, whatever the setting', () => {
		expect(whyHidden({ blocking: true }, false)).toBe('blocking');
		expect(whyHidden({ blockedBy: true }, false)).toBe('blockedBy');
	});

	it('hides someone the member mutes only when they choose to', () => {
		expect(whyHidden({ muted: true }, true)).toBe('muted');
		expect(whyHidden({ muted: true }, false)).toBeNull();
	});

	it('names the member’s block first, then theirs, then the mute', () => {
		expect(whyHidden({ blocking: true, blockedBy: true, muted: true }, true)).toBe('blocking');
		expect(whyHidden({ blockedBy: true, muted: true }, true)).toBe('blockedBy');
	});

	it('hides nobody else', () => {
		expect(whyHidden({}, true)).toBeNull();
		expect(whyHidden({ blocking: false, blockedBy: false, muted: false }, true)).toBeNull();
	});
});

describe('sightOf', () => {
	it('always shows the member to themselves', () => {
		expect(sightOf(ME, ME, { blocking: true, muted: true }, true, true)).toBeNull();
		expect(sightOf(ME, ME, {}, false, true)).toBeNull();
	});

	it('waits until it is known whether there is a block', () => {
		expect(sightOf(ME, ADA.id, {}, false, true)).toBe('wait');
		expect(sightOf(ME, ADA.id, {}, true, true)).toBeNull();
	});

	it('says block the same whoever blocked whom', () => {
		expect(sightOf(ME, ADA.id, { blocking: true }, true, false)).toBe('block');
		expect(sightOf(ME, ADA.id, { blockedBy: true }, true, false)).toBe('block');
		// Known from one side is enough to say so before the other is read.
		expect(sightOf(ME, ADA.id, { blocking: true }, false, false)).toBe('block');
	});

	it('says mute only when the member chooses to hide people they mute', () => {
		expect(sightOf(ME, ADA.id, { muted: true }, true, true)).toBe('mute');
		expect(sightOf(ME, ADA.id, { muted: true }, true, false)).toBeNull();
		expect(sightOf(ME, ADA.id, { muted: true, blockedBy: true }, true, true)).toBe('block');
	});
});

describe('reading listings', () => {
	const record = (value: unknown) => ({
		uri: 'at://did:plc:ada/app.bsky.graph.block/3a',
		cid: 'bafy',
		value
	});

	it('reads whom someone blocks from their block records', () => {
		const page = blockPage({
			records: [
				record({ $type: 'app.bsky.graph.block', subject: ME, createdAt: '2026-12-01T00:00:00Z' }),
				record({ subject: BO.id }),
				// Not a DID: skipped, but still counted, so a page of these isn't taken for the end.
				record({ subject: 'nobody' }),
				record(null),
				'nonsense'
			],
			cursor: '3a'
		});
		expect(page).toEqual({ found: [ME, BO.id], cursor: '3a', count: 5 });
	});

	it('reads which lists someone blocks with, and nothing that isn’t a list', () => {
		const page = listBlockPage({
			records: [
				record({ subject: LIST }),
				record({ subject: 'at://did:plc:x/app.bsky.feed.post/3p' }),
				record({ subject: ME })
			]
		});
		expect(page).toEqual({ found: [LIST], cursor: null, count: 3 });
	});

	it('reads whom the member mutes, and the lists they mute', () => {
		expect(
			mutePage({ mutes: [{ did: ADA.id, handle: 'ada.test' }, { handle: 'x' }], cursor: 'c' })
		).toEqual({ found: [ADA.id], cursor: 'c', count: 2 });
		expect(muteListPage({ lists: [{ uri: LIST, name: 'Spam' }, { uri: 7 }] })).toEqual({
			found: [LIST],
			cursor: null,
			count: 2
		});
	});

	it('reads who is on a list', () => {
		expect(
			memberPage({
				list: { uri: LIST },
				items: [
					{ uri: 'at://did:plc:curator/app.bsky.graph.listitem/1', subject: { did: BO.id } },
					{ subject: {} }
				]
			})
		).toEqual({ found: [BO.id], cursor: null, count: 2 });
	});

	it('reads nothing from an answer that isn’t one', () => {
		for (const answer of [null, 'x', [], { records: 'no' }, { records: [], cursor: '' }]) {
			expect(blockPage(answer)).toEqual({ found: [], cursor: null, count: 0 });
		}
	});
});

describe('readAll', () => {
	/** A listing of `pages`, each a list of DIDs, with a cursor to the next. */
	function listing(pages: string[][]) {
		const asked: (string | null)[] = [];
		const fetchPage = async (cursor: string | null) => {
			asked.push(cursor);
			const n = cursor ? Number(cursor) : 0;
			return { found: pages[n], cursor: n + 1 < pages.length ? String(n + 1) : null };
		};
		const read = (answer: unknown): Page => {
			const { found, cursor } = answer as { found: string[]; cursor: string | null };
			return { found, cursor, count: found.length };
		};
		return { asked, fetchPage, read };
	}

	it('reads every page, in order, to the end', async () => {
		const { asked, fetchPage, read } = listing([['a', 'b'], ['c'], ['d']]);
		expect(await readAll(fetchPage, read)).toEqual(['a', 'b', 'c', 'd']);
		expect(asked).toEqual([null, '1', '2']);
	});

	it('stops at the page that has what was wanted', async () => {
		const { asked, fetchPage, read } = listing([['a'], ['me', 'b'], ['c']]);
		expect(await readAll(fetchPage, read, (found) => found.includes('me'))).toEqual([
			'a',
			'me',
			'b'
		]);
		expect(asked).toHaveLength(2);
	});

	it('reads no more pages than it is allowed', async () => {
		const { asked, fetchPage, read } = listing([['a'], ['b'], ['c']]);
		expect(await readAll(fetchPage, read, undefined, 1)).toEqual(['a']);
		expect(asked).toEqual([null]);
	});

	it('stops at an empty page, or a cursor that doesn’t move, so it never loops', async () => {
		const empty = listing([['a'], [], ['b']]);
		expect(await readAll(empty.fetchPage, empty.read)).toEqual(['a']);
		let calls = 0;
		const stuck = async () => {
			calls++;
			return { found: ['a'], cursor: 'same' };
		};
		const read = (answer: unknown): Page => ({ ...(answer as Page), count: 1 });
		await readAll(stuck, read);
		expect(calls).toBe(2);
	});

	it('passes on a failure, so nothing half read is taken for the whole', async () => {
		const failing = async (cursor: string | null) => {
			if (cursor) throw new Error('down');
			return { found: ['a'], cursor: '1' };
		};
		const read = (answer: unknown): Page => ({ ...(answer as Page), count: 1 });
		await expect(readAll(failing, read)).rejects.toThrow('down');
	});
});

describe('screen', () => {
	it('leaves a stub of what they said where people talk, with nothing of it or their name', () => {
		const db = screen(rooms(), blocked);
		expect(db.messages.map((m) => [m.id, m.text, m.by.name, m.veil])).toEqual([
			[`${ADA.id}/m1`, 'hello', 'Ada', undefined],
			[`${BO.id}/m2`, '', '', 'block'],
			[`${ME}/m3`, 'hey', 'You', undefined]
		]);
		const thread = db.threads.find((t) => t.id === `${BO.id}/t2`);
		expect(thread).toMatchObject({ title: '', body: '', by: { name: '' }, veil: 'block' });
		const reply = db.replies.find((r) => r.id === `${BO.id}/r1`);
		expect(reply).toMatchObject({ body: '', by: { name: '' }, veil: 'block' });
		const poll = db.polls.find((p) => p.id === `${BO.id}/p2`);
		expect(poll).toMatchObject({ question: '', options: ['', ''], veil: 'block' });
		const comment = db.comments.find((c) => c.id === `${BO.id}/c1`);
		expect(comment).toMatchObject({ body: '', by: { name: '' }, veil: 'block' });
		// Nothing they wrote is left in what is shown.
		expect(JSON.stringify(db)).not.toMatch(/Bo’s|Bo asks|tea!|"hi"|"Bo"/);
	});

	it('leaves nothing of the pictures that went with a line behind a block, and keeps them behind a mute', () => {
		const picture = {
			repo: BO.id,
			blob: 'bafkreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a',
			mime: 'image/jpeg',
			alt: 'a heron',
			width: 4,
			height: 3
		};
		const withPictures = (): Db => {
			const db = rooms();
			db.messages[1] = { ...db.messages[1], pictures: [picture], warnings: ['nudity'] };
			return db;
		};
		const behindBlock = screen(withPictures(), blocked).messages[1];
		expect(behindBlock.veil).toBe('block');
		expect(behindBlock.pictures).toBeUndefined();
		expect(behindBlock.warnings).toBeUndefined();
		const behindMute = screen(withPictures(), muted).messages[1];
		expect(behindMute).toMatchObject({ veil: 'mute', pictures: [picture], warnings: ['nudity'] });
	});

	it('keeps everyone else’s replies under a stub, and the stub under them', () => {
		const db = screen(rooms(), blocked);
		// Ada's reply to Bo's thread stays, and so does Ada's answer to Bo's reply.
		expect(db.replies.map((r) => r.id)).toEqual([`${BO.id}/r1`, `${ADA.id}/r2`, `${ADA.id}/r3`]);
		expect(db.comments.map((c) => c.id)).toEqual([`${BO.id}/c1`, `${ADA.id}/c2`]);
	});

	it('keeps what someone muted wrote, behind the stub', () => {
		const db = screen(rooms(), muted);
		expect(db.messages[1]).toEqual({ ...rooms().messages[1], veil: 'mute' });
		expect(db.threads[1]).toMatchObject({ title: 'Bo’s', by: BO, veil: 'mute' });
		expect(db.comments[0]).toMatchObject({ body: 'tea!', veil: 'mute' });
	});

	it('looks each account up once, however much it wrote', () => {
		const looked: string[] = [];
		screen(rooms(), (did) => {
			looked.push(did);
			return blocked(did);
		});
		expect(looked).toEqual([...new Set(looked)]);
	});

	it('leaves out what a stub would say nothing about', () => {
		for (const sight of [blocked, muted, waiting]) {
			const db = screen(rooms(), sight);
			const authors = [...db.scores, ...db.answers, ...db.drawings, ...db.notes, ...db.tapes].map(
				(item) => item.by.id
			);
			expect(authors).not.toContain(BO.id);
			// A tape made from a hidden person's stays, and still says what it was made from.
			expect(db.tapes.map((t) => t.id)).toEqual([`${ADA.id}/t2`]);
			expect(db.scores.map((s) => s.id)).toEqual([`${ADA.id}/s1`]);
		}
	});

	it('leaves out someone not known yet, with whatever hangs off their thread or poll', () => {
		const db = screen(rooms(), waiting);
		expect(db.messages.map((m) => m.id)).toEqual([`${ADA.id}/m1`, `${ME}/m3`]);
		expect(db.threads.map((t) => t.id)).toEqual([`${ADA.id}/t1`]);
		// Ada's reply to Bo's waiting thread goes with it; her answer to Bo's reply names it as parent.
		expect(db.replies.map((r) => r.id)).toEqual([`${ADA.id}/r2`]);
		expect(db.replies[0].parent).toBe(`${BO.id}/r1`);
		expect(db.polls.map((p) => p.id)).toEqual([`${ME}/p1`]);
		expect(db.comments).toEqual([]);
	});

	it('still counts their votes, without saying when or naming them to the notifications', () => {
		for (const sight of [blocked, muted]) {
			const db = screen(rooms(), sight);
			const poll = db.polls.find((p) => p.id === `${ME}/p1`)!;
			expect(poll.votes).toEqual([
				{ by: ADA.id, picks: [0], at: NOW - 2 * H },
				{ by: BO.id, picks: [1] }
			]);

			const nameOf = (did: string) => ({ [ADA.id]: 'Ada', [BO.id]: 'Bo' })[did] ?? did;
			const namedIn = (rooms: Db) =>
				groupNotes(rooms, ME, { now: NOW, offset: 0, nameOf }).flatMap((note) =>
					note.who.map((who) => who.id)
				);
			// Unscreened, Bo's vote and comment would each name them.
			expect(namedIn(rooms())).toContain(BO.id);
			expect(namedIn(db)).toContain(ADA.id);
			expect(namedIn(db)).not.toContain(BO.id);
		}
	});

	it('leaves a stub of a reply under an answer, and takes the replies under their answer with it', () => {
		const db = screen(rooms(), blocked);
		expect(db.answerReplies).toEqual([
			{
				id: `${BO.id}/ar1`,
				answer: `${ME}/a3`,
				parent: null,
				body: '',
				by: { id: BO.id, name: '' },
				at: NOW - H / 2,
				veil: 'block'
			}
		]);
		expect(screen(rooms(), muted).answerReplies).toEqual([
			{ ...rooms().answerReplies[0], veil: 'mute' }
		]);
		expect(screen(rooms(), waiting).answerReplies).toEqual([]);
	});

	it('still counts their reactions, marked so they are never named', () => {
		for (const sight of [blocked, muted]) {
			const db = screen(rooms(), sight);
			expect(db.reactions.map((r) => [r.by, r.veil])).toEqual([
				[ADA.id, undefined],
				[BO.id, sight(BO.id)]
			]);
		}
		expect(screen(rooms(), waiting).reactions.map((r) => r.by)).toEqual([ADA.id]);
	});

	it('keeps their question in the rotation, without their name', () => {
		const before = rooms();
		const db = screen(before, blocked);
		expect(db.questions.map((q) => q.id)).toEqual(before.questions.map((q) => q.id));
		expect(db.questions[1]).toEqual({
			id: `${BO.id}/q2`,
			text: 'Second?',
			at: before.questions[1].at
		});
		expect(db.questions[0].by).toEqual(ADA);
		// So every member has the same question on the same day.
		const today = dayOf(NOW);
		const theirs = rotation(before.questions, today);
		const mine = rotation(db.questions, today);
		for (let day = today - 35; day <= today + 10; day++) {
			expect(mine.on(day).id).toBe(theirs.on(day).id);
		}
		// It shows as the site's own questions do, with nobody named.
		expect(mine.asked.find((turn) => turn.prompt.id === `${BO.id}/q2`)?.prompt.by).toBeUndefined();
	});

	it('changes nothing when nobody is hidden', () => {
		const before = rooms();
		expect(screen(before, () => null)).toEqual(before);
	});
});

describe('sayVeiled', () => {
	it('says a block the same way whoever blocked whom, and names nobody', () => {
		expect(sayVeiled('block', 'message')).toBe('A message hidden because of a block');
		expect(sayVeiled('block', 'reply', 3)).toBe('3 replies hidden because of a block');
		// How many wrote them isn't said for a block.
		expect(sayVeiled('block', 'message', 4, 2)).toBe('4 messages hidden because of a block');
	});

	it('says a mute is the member’s own', () => {
		expect(sayVeiled('mute', 'thread')).toBe('A thread from someone you mute');
		expect(sayVeiled('mute', 'message', 2, 2)).toBe('2 messages from people you mute');
		expect(sayVeiled('mute', 'comment', 1200)).toBe('1,200 comments from someone you mute');
	});

	it('says “an” before an album', () => {
		expect(sayVeiled('block', 'album')).toBe('An album hidden because of a block');
		expect(sayVeiled('mute', 'album', 2)).toBe('2 albums from someone you mute');
	});
});
