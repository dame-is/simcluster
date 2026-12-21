import { describe, expect, it } from 'vitest';
import { ANNOUNCEMENT } from '#lib/atproto/config.ts';
import {
	ANNOUNCEMENT_MAX,
	ANNOUNCEMENT_WHOLE,
	announcementNotes,
	announcementProblem,
	folds,
	makeAnnouncement,
	readAnnouncements
} from './announcements.ts';
import { blueskyNotes, feedHref, readItems, readSeenAt, subjectsOf } from './bluesky.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const H = 3_600_000;
const iso = (at: number) => new Date(at).toISOString();

const ANNOUNCER = 'did:plc:announcer';
const uri = (rkey: string, did = ANNOUNCER) => `at://${did}/${ANNOUNCEMENT}/${rkey}`;
const rec = (rkey: string, value: Record<string, unknown>, did = ANNOUNCER) => ({
	uri: uri(rkey, did),
	cid: 'bafy',
	value: { $type: ANNOUNCEMENT, createdAt: iso(NOW - H), ...value }
});

describe('reading announcements', () => {
	it('reads what fits, newest first, and leaves out the rest', () => {
		const answer = {
			records: [
				rec('3old', { text: 'Older', createdAt: iso(NOW - 5 * H) }),
				rec('3new', { text: '  Welcome!  ', link: '/polls' }),
				rec('3ended', { text: 'Gone', until: iso(NOW - 1) }),
				rec('3later', { text: 'Still on', until: iso(NOW + H), createdAt: iso(NOW - 2 * H) }),
				rec('3bad', { text: 42 }),
				rec('3blank', { text: '   ' }),
				rec('3js', { text: 'Bad link', link: 'javascript:alert(1)', createdAt: iso(NOW - 3 * H) }),
				// Dated ahead: read as now, not pinned to the top for ever.
				rec('3ahead', { text: 'Ahead', createdAt: iso(NOW + 48 * H) }),
				// Someone else's, which this server should not be answering with.
				rec('3other', { text: 'Not theirs' }, 'did:plc:other'),
				{ uri: uri('3novalue') }
			]
		};
		const list = readAnnouncements(ANNOUNCER, answer, NOW);
		expect(list.map((a) => [a.text, a.link])).toEqual([
			['Ahead', null],
			['Welcome!', '/polls'],
			['Still on', null],
			['Bad link', null],
			['Older', null]
		]);
		expect(list[0].at).toBe(NOW);
		expect(list[2].until).toBe(NOW + H);
		expect(readAnnouncements(ANNOUNCER, null, NOW)).toEqual([]);
		expect(readAnnouncements(ANNOUNCER, { records: 'no' }, NOW)).toEqual([]);
	});

	it('makes notifications of them that count towards the bell', () => {
		const [one] = readAnnouncements(ANNOUNCER, { records: [rec('3a', { text: 'Hi' })] }, NOW);
		const [note] = announcementNotes([one], (id) => ({ id, name: 'The mods' }));
		expect(note).toMatchObject({
			id: `announcement ${uri('3a')}`,
			source: 'announcement',
			quote: 'Hi',
			who: [{ id: ANNOUNCER, name: 'The mods' }],
			personal: true
		});
		expect(note.href).toBeUndefined();
	});
});

describe('writing an announcement', () => {
	it('builds a record that fits, with only what was given', () => {
		const made = makeAnnouncement('  Meetup on Friday \n\n\n\n details soon ', '', null, NOW);
		expect(made?.record).toEqual({
			$type: ANNOUNCEMENT,
			text: 'Meetup on Friday\n\n details soon',
			createdAt: iso(NOW)
		});
		expect(made?.rkey).toMatch(/^[a-z2-7]{13}$/);
		const full = makeAnnouncement('Vote!', 'example.com/vote', NOW + H, NOW);
		expect(full?.record).toMatchObject({ link: 'https://example.com/vote', until: iso(NOW + H) });
	});

	it('says what is wrong, and makes nothing then', () => {
		expect(announcementProblem('', '', null, NOW)).toMatch(/Write something/);
		expect(announcementProblem('x'.repeat(ANNOUNCEMENT_MAX + 1), '', null, NOW)).toMatch(/3001/);
		expect(announcementProblem('🦋'.repeat(ANNOUNCEMENT_MAX), '', null, NOW)).toBeNull();
		expect(announcementProblem('Hi', 'javascript:alert(1)', null, NOW)).toMatch(/link/);
		expect(announcementProblem('Hi', '', NOW - 1, NOW)).toMatch(/still to come/);
		expect(makeAnnouncement('', '', null, NOW)).toBeNull();
		// Each family emoji is one character but 25 bytes.
		expect(announcementProblem('👨‍👩‍👧‍👦'.repeat(700), '', null, NOW)).toMatch(/too long/);
	});

	it('makes one of the full length, which is read back whole', () => {
		const text = 'x'.repeat(ANNOUNCEMENT_MAX);
		const made = makeAnnouncement(text, '', null, NOW);
		expect(made).not.toBeNull();
		const list = readAnnouncements(ANNOUNCER, { records: [rec('3long', made!.record)] }, NOW);
		expect(list[0].text).toBe(text);
	});

	it('folds only what is longer than the length shown whole', () => {
		expect(folds('🦋'.repeat(ANNOUNCEMENT_WHOLE))).toBe(false);
		expect(folds('🦋'.repeat(ANNOUNCEMENT_WHOLE + 1))).toBe(true);
	});
});

describe('Bluesky notifications', () => {
	const ME = 'did:plc:me';
	const IN = ['did:plc:ada', 'did:plc:bo', 'did:plc:cy'];
	const post = (did: string, rkey: string) => `at://${did}/app.bsky.feed.post/${rkey}`;
	const mine = post(ME, '3mine');
	const author = (did: string, name?: string) => ({
		did,
		handle: `${did.slice(8)}.test`,
		...(name ? { displayName: name } : {}),
		avatar: 'https://cdn.bsky.app/a.jpg'
	});
	const n = (reason: string, did: string, at: number, over: Record<string, unknown> = {}) => ({
		uri: post(did, `3${reason}${at}`),
		cid: 'bafy',
		author: author(did, did === 'did:plc:ada' ? 'Ada' : undefined),
		reason,
		record: {},
		isRead: false,
		indexedAt: iso(at),
		...over
	});
	const answer = {
		seenAt: iso(NOW - 2 * H),
		notifications: [
			n('like', 'did:plc:ada', NOW - H, { reasonSubject: mine }),
			n('like', 'did:plc:bo', NOW - 2 * H, { reasonSubject: mine }),
			n('like', 'did:plc:stranger', NOW - H, { reasonSubject: mine }),
			n('repost', 'did:plc:cy', NOW - 3 * H, { reasonSubject: mine }),
			n('follow', 'did:plc:bo', NOW - 4 * H),
			n('reply', 'did:plc:cy', NOW - 30 * 60_000, { record: { text: 'Nice one' } }),
			n('mention', 'did:plc:stranger', NOW - 10 * 60_000, { record: { text: 'hey' } }),
			n('something-new', 'did:plc:ada', NOW - H),
			n('like', 'did:plc:ada', NOW, { reasonSubject: mine, indexedAt: 'not a date' }),
			{ reason: 'like' }
		]
	};
	const options = {
		inCluster: (did: string) => IN.includes(did),
		directoryHref: (did: string) => (did === 'did:plc:bo' ? '/directory/bo.test' : null),
		posts: new Map([[mine, 'My post about tea']]),
		offset: 0
	};

	it('reads the reasons it knows, with who and when', () => {
		const items = readItems(answer, NOW);
		expect(items.map((i) => i.reason)).toEqual([
			'like',
			'like',
			'like',
			'repost',
			'follow',
			'reply',
			'mention'
		]);
		expect(items[0].author).toEqual({
			id: 'did:plc:ada',
			name: 'Ada',
			handle: 'ada.test',
			avatar: 'https://cdn.bsky.app/a.jpg'
		});
		expect(items[1].author.name).toBe('bo.test');
		expect(items[5].text).toBe('Nice one');
		expect(subjectsOf(items)).toEqual([mine]);
	});

	it('reads how far the person has read in their Bluesky app', () => {
		expect(readSeenAt(answer)).toBe(NOW - 2 * H);
		expect(readSeenAt({ notifications: [] })).toBe(0);
		expect(readSeenAt({ seenAt: 'soon' })).toBe(0);
		expect(readSeenAt(null)).toBe(0);
	});

	it('keeps everyone, marks the cluster, and gathers each side apart', () => {
		const notes = blueskyNotes(readItems(answer, NOW), options);
		expect(
			notes.map((x) => [x.kind, x.who.map((w) => w.name), x.subject ?? null, x.cluster])
		).toEqual([
			['mention', ['stranger.test'], null, false],
			['reply', ['cy.test'], null, true],
			['like', ['Ada', 'bo.test'], 'My post about tea', true],
			['like', ['stranger.test'], 'My post about tea', false],
			['repost', ['cy.test'], 'My post about tea', true],
			['follow', ['bo.test'], null, true]
		]);
		const [mention, reply, like, theirs, , follow] = notes;
		expect(reply.quote).toBe('Nice one');
		expect(reply.href).toBe(`/feed?post=did:plc:cy/3reply${NOW - 30 * 60_000}`);
		expect(like.href).toBe('/feed?post=did:plc:me/3mine');
		expect(like.count).toBe(2);
		expect(follow.href).toBe('/directory/bo.test');
		// The cluster's wear the Feed's ink; the rest wear none.
		expect([like.room, theirs.room, mention.room]).toEqual(['feed', undefined, undefined]);
		expect(mention.href).toBe(`/feed?post=did:plc:stranger/3mention${NOW - 10 * 60_000}`);
		expect(notes.every((x) => x.source === 'bluesky' && x.personal)).toBe(true);
		expect(new Set(notes.map((x) => x.id)).size).toBe(notes.length);
	});

	it('sends a follow from outside the Directory to their profile, and several to no one page', () => {
		const one = blueskyNotes(readItems({ notifications: [n('follow', 'did:plc:cy', NOW)] }, NOW), {
			inCluster: () => true
		});
		expect(one[0].href).toBe('https://bsky.app/profile/did:plc:cy');
		const many = blueskyNotes(
			readItems(
				{
					notifications: [
						n('follow', 'did:plc:x1', NOW),
						n('follow', 'did:plc:x2', NOW - 60_000),
						n('follow', 'did:plc:ada', NOW - 60_000)
					]
				},
				NOW
			),
			{ ...options }
		);
		expect(many.map((x) => [x.who.length, x.cluster, x.href ?? null])).toEqual([
			[2, false, null],
			[1, true, 'https://bsky.app/profile/did:plc:ada']
		]);
	});

	it('reads the kinds beyond likes, replies and follows', () => {
		const original = post('did:plc:ada', '3orig');
		const items = readItems(
			{
				notifications: [
					n('like-via-repost', 'did:plc:bo', NOW - 1000, {
						reasonSubject: `at://${ME}/app.bsky.feed.repost/3rp`,
						record: { subject: { uri: original } }
					}),
					n('subscribed-post', 'did:plc:cy', NOW - 2000, { record: { text: 'New thing' } }),
					n('starterpack-joined', 'did:plc:stranger', NOW - 3000, {
						starterPack: { record: { name: 'Moth people' } }
					}),
					n('verified', 'did:plc:stranger', NOW - 4000)
				]
			},
			NOW
		);
		expect(items.map((i) => i.reason)).toEqual([
			'like-via-repost',
			'subscribed-post',
			'starterpack-joined',
			'verified'
		]);
		// A like of their repost is about the post they reposted.
		expect(items[0].subject).toBe(original);
		expect(subjectsOf(items)).toEqual([original]);
		const notes = blueskyNotes(items, {
			...options,
			posts: new Map([[original, 'The reposted post']])
		});
		expect(notes.map((x) => [x.kind, x.verb, x.subject ?? null, x.href])).toEqual([
			['like-via-repost', 'liked your repost', 'The reposted post', '/feed?post=did:plc:ada/3orig'],
			['subscribed-post', 'posted', null, `/feed?post=did:plc:cy/3subscribed-post${NOW - 2000}`],
			[
				'starterpack-joined',
				'joined Bluesky through your starter pack',
				'Moth people',
				'https://bsky.app/profile/did:plc:stranger'
			],
			['verified', 'verified your account', null, 'https://bsky.app/profile/did:plc:stranger']
		]);
		expect(notes[1].quote).toBe('New thing');
	});

	it('knows a post’s page in the Feed', () => {
		expect(feedHref(mine)).toBe('/feed?post=did:plc:me/3mine');
		expect(feedHref('at://did:plc:me/app.bsky.feed.like/3x')).toBeNull();
		expect(feedHref(undefined)).toBeNull();
	});
});
