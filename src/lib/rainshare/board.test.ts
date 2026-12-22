import { describe, expect, it } from 'vitest';
import { GROUP, RAINSHARE } from '#lib/atproto/config.ts';
import { boardFrom, changed, httpLink, isOpen, sectionsOf, type Raw } from './board.ts';
import { isForSite, SITE_SUBJECT } from './draft.ts';
import { brief, jobAndNotes, LABEL, recordUri, whereText } from './kit.js';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const ME = 'did:plc:me';
const KAI = 'did:plc:kai';
const C = RAINSHARE.collections;
let n = 0;

const at = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();
const uriOf = (raw: Raw) => recordUri(RAINSHARE.space, raw.repo, raw.collection, raw.rkey);
const cid = () => `bafyreib${String(++n).padStart(4, '0')}`;

function seed(
	repo: string,
	title: string,
	hoursAgo: number,
	more: Record<string, unknown> = {}
): Raw {
	return {
		repo,
		collection: C.seed,
		rkey: `3seed${++n}`,
		cid: cid(),
		value: {
			$type: C.seed,
			title,
			audience: { $type: `${C.seed}#group`, group: GROUP.did },
			createdAt: at(hoursAgo),
			...more
		}
	};
}

function about(collection: string, repo: string, of: Raw, more: Record<string, unknown> = {}): Raw {
	return {
		repo,
		collection,
		rkey: `3rec${++n}`,
		cid: cid(),
		value: {
			$type: collection,
			seed: { uri: uriOf(of), cid: of.cid },
			createdAt: at(1),
			...more
		}
	};
}

const label = (repo: string, uri: string, val = '!takedown', more = {}): Raw => ({
	repo,
	collection: LABEL,
	rkey: `3lab${++n}`,
	cid: cid(),
	value: { $type: LABEL, uri, val, ...more }
});

describe('boardFrom', () => {
	it('puts each ask together with what points at it, newest first', () => {
		const older = seed(KAI, 'Fix the map’s zoom', 30);
		const newer = seed(ME, 'A dark mode for the arcade', 2);
		const take = about(C.take, KAI, newer, { until: at(-72) });
		const comment = about(C.comment, KAI, older, { text: 'Which zoom?' });
		const board = boardFrom([older, newer, take, comment], { viewer: ME, now: NOW });

		expect(board.map((a) => a.value.title)).toEqual([
			'A dark mode for the arcade',
			'Fix the map’s zoom'
		]);
		expect(board[0].takes).toHaveLength(1);
		expect(board[0].mine).toBe(true);
		expect(board[0].id).toBe(`${ME}/${newer.rkey}`);
		expect(board[0].uri).toBe(uriOf(newer));
		expect(board[0].space).toBe(RAINSHARE.space);
		expect(board[0].group?.did).toBe(GROUP.did);
		expect(board[1].comments?.map((c) => c.value.text)).toEqual(['Which zoom?']);
		expect(board[1].mine).toBe(false);
	});

	it('says where each ask stands', () => {
		const open = seed(ME, 'Open', 5);
		const onIt = seed(ME, 'On it', 4);
		const turnedIn = seed(ME, 'Turned in', 3);
		const closed = seed(ME, 'Closed', 2, { state: 'closed' });
		const done = seed(ME, 'Done', 1, { state: 'sprouted' });
		const board = boardFrom(
			[
				open,
				onIt,
				turnedIn,
				closed,
				done,
				about(C.take, KAI, onIt, { until: at(-48) }),
				about(C.delivery, KAI, turnedIn, { url: 'https://github.com/dame-is/simcluster/pull/1' })
			],
			{ viewer: ME, now: NOW }
		);
		const status = Object.fromEntries(board.map((a) => [a.value.title, a.status]));
		expect(status).toEqual({
			Open: 'open',
			'On it': 'on-it',
			'Turned in': 'turned-in',
			Closed: 'closed',
			Done: 'done'
		});
		expect(
			board
				.filter(isOpen)
				.map((a) => a.value.title)
				.sort()
		).toEqual(['On it', 'Open', 'Turned in']);
	});

	it('leaves out what the group took down, and only the group’s own labels count', () => {
		const spam = seed(KAI, 'Buy my thing', 3);
		const fine = seed(KAI, 'A real ask', 2);
		const troll = seed('did:plc:troll', 'Another', 1);
		const board = boardFrom(
			[
				spam,
				fine,
				troll,
				label(GROUP.did, uriOf(spam)),
				label(GROUP.did, 'did:plc:troll', '!hide'),
				label(ME, uriOf(fine)),
				label(GROUP.did, uriOf(fine), '!takedown', { neg: true })
			],
			{ now: NOW }
		);
		expect(board.map((a) => a.value.title)).toEqual(['A real ask']);
	});

	it('leaves out records it can’t show', () => {
		const ok = seed(KAI, 'Fine', 2);
		const untitled = seed(KAI, '', 1);
		const wrongType = { ...seed(KAI, 'Says it is a take', 1) };
		wrongType.value = { ...(wrongType.value as object), $type: C.take };
		const stray = about(C.comment, KAI, ok, { text: '' });
		const board = boardFrom([ok, untitled, wrongType, stray], { now: NOW });
		expect(board.map((a) => a.value.title)).toEqual(['Fine']);
		expect(board[0].comments).toEqual([]);
	});

	it('leaves out an ask with a field of the wrong kind', () => {
		const wrong: Record<string, unknown>[] = [
			{ spec: 1 },
			{ size: {} },
			{ sproutedWith: 'x' },
			{ sproutedWith: {} },
			{ sproutedWith: [null] },
			{ sproutedWith: [{ uri: 1 }] },
			{ subject: 'x' },
			{ subject: { ...SITE_SUBJECT, name: ['a/b'] } },
			{ subject: { ...SITE_SUBJECT, $type: {} } },
			{ subject: { $type: `${C.seed}#githubIssue`, repo: 'a/b', number: {} } },
			{ wants: 'x' },
			{ wants: { tests: {} } },
			{ wants: { maxDiffLines: {} } },
			{ wants: { harnesses: 'abc' } },
			{ wants: { harnesses: [1] } }
		];
		const ok = seed(KAI, 'Fine', 2);
		for (const more of wrong) {
			const board = boardFrom([ok, seed(KAI, 'Not', 1, more)], { now: NOW });
			expect(board.map((a) => a.value.title)).toEqual(['Fine']);
		}
	});

	it('leaves out an ask with more words than Rainshare takes, counting as a person does', () => {
		const flag = '🏳️‍🌈';
		const fits = [{ spec: 'a'.repeat(10_000) }, { spec: flag.repeat(5_000) }, { spec: '' }];
		const long = [
			{ spec: 'a'.repeat(10_001) },
			{ spec: '\r\n'.repeat(10_001) },
			{ spec: `a${'\u0301'.repeat(40_000)}` },
			{ specUrl: `https://example.com/${'a'.repeat(2048)}` },
			{ wants: { notes: 'a'.repeat(2049) } }
		];
		const shown = (more: Record<string, unknown>) =>
			boardFrom([seed(KAI, 'Long', 1, more)], { now: NOW }).length;
		expect(fits.map(shown)).toEqual(fits.map(() => 1));
		expect(long.map(shown)).toEqual(long.map(() => 0));
	});

	it('leaves out a take or work turned in with a field of the wrong kind', () => {
		const ask = seed(ME, 'Fine', 2);
		const url = 'https://github.com/dame-is/simcluster/pull/1';
		const board = boardFrom(
			[
				ask,
				about(C.take, KAI, ask, { until: {} }),
				about(C.take, KAI, ask, { updatedAt: {} }),
				about(C.take, KAI, ask, { note: {} }),
				about(C.take, KAI, ask, { setup: { harness: {} } }),
				about(C.delivery, KAI, ask, { url: {}, pull: url }),
				about(C.delivery, KAI, ask, { url, pull: {} }),
				about(C.delivery, KAI, ask, { url, note: {} }),
				about(C.delivery, KAI, ask, { url, sessionUrl: {} }),
				about(C.delivery, KAI, ask, { url, setup: 'x' })
			],
			{ now: NOW }
		);
		expect(board[0].takes).toEqual([]);
		expect(board[0].deliveries).toEqual([]);
	});

	it('reads an ask with everything Rainshare writes in one, and leaves it as it was written', () => {
		const url = 'https://github.com/dame-is/simcluster/pull/1';
		const ask = seed(ME, 'Everything', 3, {
			spec: 'Some words',
			specUrl: 'https://example.com/',
			subject: {
				$type: `${C.seed}#githubIssue`,
				repo: 'dame-is/simcluster',
				number: 3,
				url: 'https://github.com/dame-is/simcluster/issues/3'
			},
			size: 'small',
			stage: 'young',
			owner: null,
			parallel: true,
			tags: ['web'],
			wants: {
				families: ['claude'],
				level: 'mid',
				models: ['sonnet'],
				harnesses: ['claude-code'],
				tests: 'required',
				maxDiffLines: 200,
				notes: 'No new dependencies'
			},
			sproutedWith: [{ uri: 'at://did:plc:kai/dev.rainshare.delivery/3k', cid: cid() }],
			state: 'sprouted',
			updatedAt: at(1),
			later: { anything: [1] }
		});
		const setup = { harness: 'claude-code', models: ['sonnet'], plan: 'claude' };
		const take = about(C.take, KAI, ask, { until: at(-48), updatedAt: at(1), note: 'Hi', setup });
		const work = about(C.delivery, KAI, ask, {
			url,
			pull: 'at://did:plc:kai/org.tangled.track.ticket/3k',
			note: 'Here',
			sessionUrl: 'https://example.com/session',
			setup
		});
		const [got] = boardFrom([ask, take, work], { viewer: ME, now: NOW });
		expect(got.value).toBe(ask.value);
		expect(got.status).toBe('done');
		expect(got.takes).toHaveLength(1);
		expect(got.deliveries).toHaveLength(1);
		expect(isForSite(got.value.subject)).toBe(true);
		expect(whereText(got.value)).toBe('GitHub issue #3, dame-is/simcluster');
		expect(jobAndNotes(got.value)).toContain('Tests required.');
		expect(brief(got, { viewer: ME, now: NOW })).toContain('Some words');
	});

	it('gives each ask only what points at it, oldest first', () => {
		const one = seed(ME, 'One', 9);
		const two = seed(ME, 'Two', 8);
		const said = (of: Raw, text: string, hoursAgo: number) =>
			about(C.comment, KAI, of, { text, createdAt: at(hoursAgo) });
		const board = boardFrom(
			[said(one, 'later', 1), said(two, 'elsewhere', 2), one, two, said(one, 'first', 3)],
			{ now: NOW }
		);
		const comments = board.map((a) => a.comments?.map((c) => c.value.text));
		expect(comments).toEqual([['elsewhere'], ['first', 'later']]);
	});

	it('never dates an ask later than now', () => {
		const ahead = seed(KAI, 'From the future', -48);
		expect(boardFrom([ahead], { now: NOW })[0].at).toBe(NOW);
	});
});

describe('sectionsOf', () => {
	const PULL = { url: 'https://github.com/dame-is/simcluster/pull/1' };
	const listed = (raws: Raw[]) =>
		sectionsOf(boardFrom(raws, { viewer: ME, now: NOW })).map((section) => [
			section.name,
			section.asks.map((ask) => ask.value.title)
		]);

	it('puts each open ask under how far along it is, newest first, and leaves out the finished', () => {
		const old = seed(ME, 'Wanted a while', 9);
		const recent = seed(KAI, 'Wanted lately', 5);
		const taken = seed(ME, 'Taken', 4);
		const turnedIn = seed(ME, 'Turned in', 3);
		expect(
			listed([
				old,
				recent,
				taken,
				turnedIn,
				seed(ME, 'Closed', 2, { state: 'closed' }),
				seed(ME, 'Done', 1, { state: 'sprouted' }),
				about(C.take, KAI, taken, { until: at(-48) }),
				about(C.delivery, KAI, turnedIn, PULL)
			])
		).toEqual([
			['Wanted', ['Wanted lately', 'Wanted a while']],
			['On it', ['Taken']],
			['Turned in', ['Turned in']]
		]);
	});

	it('shows an ask once, as turned in, when someone else is still on it', () => {
		const ask = seed(ME, 'Both', 3);
		expect(
			listed([
				ask,
				about(C.take, 'did:plc:lou', ask, { until: at(-48) }),
				about(C.delivery, KAI, ask, PULL)
			])
		).toEqual([
			['Wanted', []],
			['Turned in', ['Both']]
		]);
	});

	it('wants an ask again once the days of whoever was on it have run out', () => {
		const ask = seed(ME, 'Let go', 90);
		const take = about(C.take, KAI, ask, { createdAt: at(80), until: at(56) });
		expect(listed([ask, take])).toEqual([['Wanted', ['Let go']]]);
	});

	it('keeps only Wanted when there is nothing to show', () => {
		expect(listed([])).toEqual([['Wanted', []]]);
	});
});

describe('changed', () => {
	const ask = () => boardFrom([seed(ME, 'Mine', 3)], { viewer: ME, now: NOW })[0];

	it('closes an ask and keeps it the group’s, and when it was asked', () => {
		const before = ask();
		const after = changed(before, { state: 'closed' });
		expect(after.state).toBe('closed');
		expect(after.title).toBe('Mine');
		expect(after.createdAt).toBe(before.value.createdAt);
		expect(after.audience).toEqual({ $type: `${C.seed}#group`, group: GROUP.did });
		expect(after.updatedAt).toBeTruthy();
	});

	it('reopens a closed ask', () => {
		const closed = ask();
		closed.value = changed(closed, { state: 'closed' });
		expect(changed(closed, { state: 'open' }).state).toBeUndefined();
	});
});

describe('httpLink', () => {
	it('lets through only http and https', () => {
		expect(httpLink('https://github.com/dame-is/simcluster/pull/2')).toBe(
			'https://github.com/dame-is/simcluster/pull/2'
		);
		expect(httpLink('javascript:alert(1)')).toBeNull();
		expect(httpLink('data:text/html,hi')).toBeNull();
		expect(httpLink('not a link')).toBeNull();
		expect(httpLink(42)).toBeNull();
	});
});
