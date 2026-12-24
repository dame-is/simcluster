import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anchorOf } from '#lib/forum/tree.ts';
import {
	COLLECTIONS,
	GRAIN,
	GROUP,
	LABEL,
	MEMBERS_SPACE,
	META_SPACE,
	MODERATE_SCOPES,
	RAINSHARE,
	REDTHAT,
	ROOMS_SPACE
} from './config.ts';
import type { Standing } from './group.svelte.ts';
import {
	aboutOf,
	eventLine,
	gistOf,
	hiddenOf,
	hidesIn,
	mayLabel,
	moderates,
	NO_POWERS,
	poolGist,
	powersOf,
	readHistory,
	readSubjects,
	reasonName,
	type InPool
} from './moderation.ts';
import { check, idOf, make, uriOf, type Label, type Rec } from './records.ts';
import { reachesSpace } from './scope.ts';

const host = vi.hoisted(() => ({ session: null as unknown }));
vi.mock('./account.svelte.ts', () => ({
	account: {
		get groupSession() {
			return host.session;
		}
	}
}));

const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const NOW = Date.parse('2026-12-20T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const DEFS = 'org.atgrp.mod.defs';

const standing = (over: Partial<Standing> = {}): Standing => ({
	member: true,
	confirmed: true,
	roles: ['member'],
	actions: [],
	labelSpaces: [],
	request: null,
	...over
});

function rec(repo: string, write: ReturnType<(typeof make)[keyof typeof make]>): Rec {
	if (!write) throw new Error('the record did not fit its lexicon');
	return { repo, collection: write.collection, rkey: write.rkey, value: write.record };
}

describe('powersOf', () => {
	it('gives a plain member, and anyone not in the group, nothing to do for it', () => {
		expect(powersOf(null)).toEqual(NO_POWERS);
		expect(powersOf(standing())).toEqual(NO_POWERS);
		expect(powersOf(standing({ member: false, actions: ['label', 'eject'] }))).toEqual(NO_POWERS);
		expect(moderates(NO_POWERS)).toBe(false);
	});

	it('lets an admin who may label in the rooms hide there, and do the rest', () => {
		const admin = standing({
			roles: ['admin', 'member'],
			actions: ['admit', 'eject', 'label', 'mod.read', 'mod.resolve', 'role.assign'],
			labelSpaces: [META_SPACE, MEMBERS_SPACE, ROOMS_SPACE]
		});
		expect(powersOf(admin)).toEqual({ hide: true, read: true, resolve: true, eject: true });
	});

	it('does not let a moderator hide in the rooms when the host lists only other spaces', () => {
		// Atmosphere Groups' moderation set covers labels in the meta and members spaces only.
		const moderator = standing({
			roles: ['moderator', 'member'],
			actions: ['eject', 'mod.read', 'mod.resolve'],
			labelSpaces: [META_SPACE, MEMBERS_SPACE]
		});
		const powers = powersOf(moderator);
		expect(powers).toEqual({ hide: false, read: true, resolve: true, eject: true });
		expect(moderates(powers)).toBe(true);
	});

	it('reads the label action as every space where the host names none', () => {
		expect(powersOf(standing({ actions: ['label'] })).hide).toBe(true);
		expect(mayLabel(standing({ actions: ['label'] }), GRAIN.space)).toBe(true);
		expect(mayLabel(standing(), GRAIN.space)).toBe(false);
		expect(mayLabel(standing({ member: false, actions: ['label'] }), GRAIN.space)).toBe(false);
	});

	it('goes space by space where the host names them', () => {
		const some = standing({ labelSpaces: [ROOMS_SPACE, GRAIN.space] });
		expect(mayLabel(some, GRAIN.space)).toBe(true);
		expect(mayLabel(some, RAINSHARE.space)).toBe(false);
		expect(mayLabel(null, GRAIN.space)).toBe(false);
	});
});

describe('the queue', () => {
	it('reads subjects, and leaves out what does not fit', () => {
		const uri = uriOf(BO, COLLECTIONS.message, '3abc');
		const { subjects, cursor } = readSubjects({
			cursor: 'next',
			subjects: [
				{
					subject: uri,
					status: 'open',
					reportCount: 2,
					tags: ['spam', 'NOT OK', 3],
					createdAt: iso(NOW - 1000),
					updatedAt: iso(NOW)
				},
				{ subject: BO, status: 'resolved', createdAt: iso(NOW), updatedAt: iso(NOW) },
				{ subject: uri, status: 'pending', createdAt: iso(NOW), updatedAt: iso(NOW) },
				{ subject: uri, status: 'open', createdAt: 'yesterday', updatedAt: iso(NOW) },
				'nonsense'
			]
		});
		expect(cursor).toBe('next');
		expect(subjects).toEqual([
			{
				subject: uri,
				status: 'open',
				reports: 2,
				tags: ['spam'],
				created: NOW - 1000,
				updated: NOW
			},
			{ subject: BO, status: 'resolved', reports: 0, tags: [], created: NOW, updated: NOW }
		]);
		expect(readSubjects(null)).toEqual({ subjects: [] });
	});

	it('reads a history, and says each thing done in a line', () => {
		const event = (id: string, body: unknown, by?: string) => ({
			eventId: id,
			createdAt: iso(NOW),
			subject: BO,
			event: body,
			...(by ? { createdBy: by } : {})
		});
		const { events } = readHistory({
			events: [
				event(
					'1',
					{ $type: `${DEFS}#reportEvent`, reasonType: `${DEFS}#reasonSpam`, reason: 'ads' },
					ADA
				),
				event('2', { $type: `${DEFS}#labelEvent`, uri: 'at://x', val: '!hide' }, 'not a did'),
				event('3', { $type: `${DEFS}#labelEvent`, uri: 'at://x', val: '!hide', deleted: true }),
				event('4', { $type: `${DEFS}#statusEvent`, status: 'resolved', note: 'done' }),
				event('5', { $type: `${DEFS}#tagEvent`, add: ['spam'], remove: [] }),
				event('6', { $type: `${DEFS}#ejectEvent` }),
				event('7', { $type: 'something.new' }),
				{ eventId: '8', createdAt: 'never', event: {} }
			]
		});
		expect(events.map((e) => e.id)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
		expect(events[0]).toEqual({
			id: '1',
			at: NOW,
			by: ADA,
			what: { kind: 'report', reason: `${DEFS}#reasonSpam`, text: 'ads' }
		});
		expect(events[1].by).toBeUndefined();
		expect(events.map((e) => eventLine(e.what))).toEqual([
			'Reported: spam',
			'Hidden',
			'Shown again',
			'Resolved, with a note',
			'Tagged spam',
			'Put out of the group',
			'Something the site doesn’t know how to say'
		]);
	});

	it('says pinning and unpinning in a line', () => {
		expect(eventLine({ kind: 'label', val: 'pin', deleted: false })).toBe('Pinned');
		expect(eventLine({ kind: 'label', val: 'pin', deleted: true })).toBe('Unpinned');
		expect(eventLine({ kind: 'label', val: 'spoiler', deleted: false })).toBe('Labelled spoiler');
	});

	it('names a reason the site does not know', () => {
		expect(reasonName(`${DEFS}#reasonRude`)).toBe('Rude or hateful');
		expect(reasonName('com.example#reasonNew')).toBe('Another reason');
	});
});

describe('what a subject is', () => {
	it('tells an account from a record in the rooms, and from anything else', () => {
		expect(aboutOf(BO)).toEqual({ kind: 'account', did: BO });
		const uri = uriOf(BO, COLLECTIONS.thread, '3abc');
		expect(aboutOf(uri)).toEqual({
			kind: 'room',
			repo: BO,
			collection: COLLECTIONS.thread,
			rkey: '3abc',
			id: idOf(BO, '3abc')
		});
		expect(aboutOf(`at://${BO}/app.bsky.feed.post/3abc`)).toEqual({ kind: 'elsewhere' });
		expect(aboutOf(`${META_SPACE}/${BO}/x/1`)).toEqual({ kind: 'elsewhere' });
	});

	it('tells which room a record in a space of its own is in', () => {
		const post = REDTHAT.collections.post;
		expect(aboutOf(`${REDTHAT.space}/${BO}/${post}/3abc`)).toEqual({
			kind: 'pool',
			room: 'redthat',
			repo: BO,
			collection: post,
			rkey: '3abc',
			id: idOf(BO, '3abc')
		});
		const album = `${GRAIN.space}/${BO}/${GRAIN.collections.gallery}/1`;
		expect(aboutOf(album)).toMatchObject({ kind: 'pool', room: 'photos' });
		const ask = `${RAINSHARE.space}/${BO}/${RAINSHARE.collections.seed}/1`;
		expect(aboutOf(ask)).toMatchObject({ kind: 'pool', room: 'rainshare' });
		expect(aboutOf(`${REDTHAT.space}/${BO}/${post}`)).toEqual({ kind: 'elsewhere' });
	});

	it('hides a record in the space it is in, and nothing else', () => {
		expect(hidesIn(uriOf(BO, COLLECTIONS.note, '1'))).toBe(ROOMS_SPACE);
		for (const { space, collections } of [REDTHAT, GRAIN, RAINSHARE]) {
			expect(hidesIn(`${space}/${BO}/${collections.comment}/1`)).toBe(space);
		}
		expect(hidesIn(BO)).toBeNull();
		expect(hidesIn(`at://${BO}/app.bsky.feed.post/1`)).toBeNull();
	});

	it('asks for labels, signing in as the group, in every space it can hide things in', () => {
		for (const space of [ROOMS_SPACE, REDTHAT.space, GRAIN.space, RAINSHARE.space]) {
			const type = space.split('/')[2];
			expect(MODERATE_SCOPES).toContain(
				`space:${type}?authority=${GROUP.did}&skey=self&collection=${LABEL}`
			);
			expect(reachesSpace(MODERATE_SCOPES.join(' '), type), type).toBe(true);
		}
		// From before the site asked for the last two.
		const before = MODERATE_SCOPES.slice(0, 4).join(' ');
		expect(reachesSpace(before, REDTHAT.type)).toBe(true);
		expect(reachesSpace(before, GRAIN.type)).toBe(false);
		expect(reachesSpace(before, RAINSHARE.type)).toBe(false);
	});

	it('says what a record is, what it says and where it is', () => {
		const line = check(rec(BO, make.message('buy my coins', NOW)))!;
		expect(gistOf(line)).toEqual({
			what: 'A line in the chat',
			says: 'buy my coins',
			href: '/chat',
			by: BO,
			at: NOW
		});
		const inArcade = check(rec(BO, make.message('in the arcade', NOW, 'arcade')))!;
		expect(gistOf(inArcade)).toMatchObject({
			what: 'A line in the Arcade chat',
			href: '/chat?channel=arcade'
		});

		const thread = rec(ADA, make.thread('Hello', 'First post', NOW));
		const threadId = idOf(ADA, thread.rkey);
		const reply = rec(BO, make.reply(threadId, 'a reply', NOW));
		const gist = gistOf(check(reply)!);
		expect(gist.what).toBe('A reply in the forum');
		expect(gist.href).toBe(
			`/forum?thread=${encodeURIComponent(threadId)}#${anchorOf(idOf(BO, reply.rkey))}`
		);
		expect(gistOf(check(thread)!).says).toBe('Hello. First post');

		const poll = rec(ADA, make.poll('Lunch?', ['Yes', 'No'], 'voters', null, NOW));
		const pollId = idOf(ADA, poll.rkey);
		const comment = gistOf(check(rec(BO, make.comment(pollId, 'yes please', NOW)))!);
		expect(comment.what).toBe('A comment on a poll');
		expect(comment.href).toBe(`/polls?poll=${encodeURIComponent(pollId)}`);
		const answerId = idOf(ADA, 'rabbit-hole');
		const toAnswer = gistOf(check(rec(BO, make.answerReply(answerId, 'Which moss?', NOW)))!);
		expect(toAnswer).toMatchObject({
			what: 'A reply to an icebreaker answer',
			says: 'Which moss?',
			href: '/icebreakers'
		});
	});

	describe('in a room with a space of its own', () => {
		const inPool = (space: string, collection: string, rkey = '2') =>
			aboutOf(`${space}/${BO}/${collection}/${rkey}`) as InPool;
		const adas = encodeURIComponent(idOf(ADA, '1'));

		it('says what is on redth.at', () => {
			const { post, comment } = REDTHAT.collections;
			const written = { title: 'Buy my coins', text: 'So many coins', createdAt: iso(NOW) };
			expect(poolGist(inPool(REDTHAT.space, post), written)).toEqual({
				what: 'A post on redth.at',
				says: 'Buy my coins. So many coins',
				href: `/redthat?post=${encodeURIComponent(idOf(BO, '2'))}`,
				by: BO,
				at: NOW
			});
			const on = (uri: string) =>
				poolGist(inPool(REDTHAT.space, comment), { text: 'No', reply: { root: { uri } } });
			const href = `/redthat?post=${adas}#${anchorOf(idOf(BO, '2'))}`;
			expect(on(`${REDTHAT.space}/${ADA}/${post}/1`)).toMatchObject({ says: 'No', href });
			expect(on(`at://${ADA}/${post}/1`).href).toBe(href);
			expect(on('https://example.com').href).toBe('/redthat');
		});

		it('says what is in Photos and on the Rainshare board', () => {
			const { gallery, comment } = GRAIN.collections;
			expect(poolGist(inPool(GRAIN.space, gallery), { title: 'Beach' })).toMatchObject({
				what: 'An album in Photos',
				says: 'Beach',
				href: `/photos?album=${encodeURIComponent(idOf(BO, '2'))}`,
				at: null
			});
			const said = { text: 'Ugly', subject: `at://${ADA}/${gallery}/1` };
			expect(poolGist(inPool(GRAIN.space, comment), said)).toMatchObject({
				says: 'Ugly',
				href: `/photos?album=${adas}`
			});
			const { seed, delivery } = RAINSHARE.collections;
			const work = {
				url: 'https://example.com/pull/1',
				note: 'Done',
				seed: { uri: `${RAINSHARE.space}/${ADA}/${seed}/1` }
			};
			expect(poolGist(inPool(RAINSHARE.space, delivery), work)).toMatchObject({
				what: 'Work turned in on Rainshare',
				says: 'https://example.com/pull/1. Done',
				href: `/rainshare?ask=${adas}`
			});
		});

		it('takes nothing in a record to be what it should be, and names one that is gone', () => {
			const about = inPool(REDTHAT.space, REDTHAT.collections.comment);
			for (const value of [null, 'text', [], { text: { a: 1 }, reply: 7, createdAt: {} }])
				expect(poolGist(about, value)).toEqual({
					what: 'A comment on redth.at',
					says: '',
					href: '/redthat',
					by: BO,
					at: null
				});
			const long = poolGist(about, { text: 'word '.repeat(100_000) }, 40);
			expect(long.says.length).toBeLessThanOrEqual(41);
			expect(poolGist(inPool(GRAIN.space, 'com.example.thing'), {}).what).toBe(
				'Something in Photos'
			);
		});
	});

	it('cuts what a record says short', () => {
		const long = check(rec(BO, make.message('word '.repeat(100), NOW)))!;
		expect(gistOf(long, 40).says.length).toBeLessThanOrEqual(41);
	});
});

describe('hiddenOf', () => {
	it('lists what is hidden, latest first, with every label that hides it', () => {
		const a = uriOf(BO, COLLECTIONS.message, '1');
		const b = uriOf(BO, COLLECTIONS.message, '2');
		const label = (rkey: string, uri: string, val: string, at: number): Label => ({
			rkey,
			uri,
			val,
			at
		});
		const hidden = hiddenOf([
			label('k1', a, '!hide', NOW - 3000),
			label('k2', b, '!hide', NOW - 2000),
			label('k3', a, '!takedown', NOW - 1000),
			label('k4', b, 'spoiler', NOW)
		]);
		expect(hidden.map((h) => [h.uri, h.labels.map((l) => l.rkey), h.at])).toEqual([
			[a, ['k1', 'k3'], NOW - 1000],
			[b, ['k2'], NOW - 2000]
		]);
	});
});

describe('reading the queue', () => {
	/** The host's answers, given when the test says. */
	let asked: { status: string; answer: (res: Response) => void }[];
	const page = (did: string, status: string) =>
		Response.json({
			subjects: [{ subject: did, status, createdAt: iso(NOW), updatedAt: iso(NOW) }]
		});

	async function backRoom() {
		vi.resetModules();
		const { moderation } = await import('./moderation.svelte.ts');
		return moderation;
	}

	beforeEach(() => {
		asked = [];
		host.session = {
			did: GROUP.did,
			fetchHandler: (path: string) =>
				new Promise<Response>((answer) =>
					asked.push({ status: new URLSearchParams(path.split('?')[1]).get('status')!, answer })
				)
		};
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		return () => vi.restoreAllMocks();
	});

	it('shows the resolved reports when they are asked for while the open ones load', async () => {
		for (const openFirst of [true, false]) {
			asked = [];
			const moderation = await backRoom();
			const open = moderation.loadQueue();
			const resolved = moderation.loadQueue('resolved');
			expect(moderation.queueStatus).toBe('resolved');
			// The page asks again whenever there is no list to show: that is the same read.
			await moderation.loadQueue();
			expect(asked.map((a) => a.status)).toEqual(['open', 'resolved']);

			const answers = [
				() => asked[0].answer(page(ADA, 'open')),
				() => asked[1].answer(page(BO, 'resolved'))
			];
			const reads = [open, resolved];
			for (const n of openFirst ? [0, 1] : [1, 0]) {
				answers[n]();
				await reads[n];
				expect(moderation.queueLoading).toBe(openFirst && n === 0);
			}
			expect(moderation.queue?.map((s) => s.subject)).toEqual([BO]);
		}
	});

	it('says nothing of a failure to read what is not wanted any more', async () => {
		const moderation = await backRoom();
		const open = moderation.loadQueue();
		const resolved = moderation.loadQueue('resolved');
		asked[0].answer(new Response('', { status: 502 }));
		await open;
		expect(moderation.queueError).toBeNull();
		asked[1].answer(new Response('', { status: 502 }));
		await resolved;
		expect(moderation.queueError).toMatch(/did not answer/);
	});

	it('leaves the queue empty when they stop acting as the group before it is read', async () => {
		const moderation = await backRoom();
		const open = moderation.loadQueue();
		moderation.forget();
		expect(moderation.queueLoading).toBe(false);
		asked[0].answer(page(ADA, 'open'));
		await open;
		expect(moderation.queue).toBeNull();
	});
});
