import { describe, expect, it } from 'vitest';
import { ANNOUNCEMENT } from '#lib/atproto/config.ts';
import {
	ANNOUNCEMENT_MAX,
	announcementNotes,
	announcementProblem,
	makeAnnouncement,
	readAnnouncements
} from './announcements.ts';
import { blueskyNotes, feedHref, readItems, subjectsOf } from './bluesky.ts';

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
		expect(announcementProblem('x'.repeat(ANNOUNCEMENT_MAX + 1), '', null, NOW)).toMatch(/601/);
		expect(announcementProblem('🦋'.repeat(ANNOUNCEMENT_MAX), '', null, NOW)).toBeNull();
		expect(announcementProblem('Hi', 'javascript:alert(1)', null, NOW)).toMatch(/link/);
		expect(announcementProblem('Hi', '', NOW - 1, NOW)).toMatch(/still to come/);
		expect(makeAnnouncement('', '', null, NOW)).toBeNull();
		// Each family emoji is one character but 25 bytes.
		expect(announcementProblem('👨‍👩‍👧‍👦'.repeat(200), '', null, NOW)).toMatch(/too long/);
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
		notifications: [
			n('like', 'did:plc:ada', NOW - H, { reasonSubject: mine }),
			n('like', 'did:plc:bo', NOW - 2 * H, { reasonSubject: mine }),
			n('like', 'did:plc:stranger', NOW - H, { reasonSubject: mine }),
			n('repost', 'did:plc:cy', NOW - 3 * H, { reasonSubject: mine }),
			n('follow', 'did:plc:bo', NOW - 4 * H),
			n('reply', 'did:plc:cy', NOW - 30 * 60_000, { record: { text: 'Nice one' } }),
			n('mention', 'did:plc:stranger', NOW - 10 * 60_000, { record: { text: 'hey' } }),
			n('starterpack-joined', 'did:plc:ada', NOW - H),
			n('like', 'did:plc:ada', NOW, { reasonSubject: mine, indexedAt: 'not a date' }),
			{ reason: 'like' }
		]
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

	it('keeps only the cluster, and gathers likes, reposts and follows', () => {
		const notes = blueskyNotes(readItems(answer, NOW), {
			inCluster: (did) => IN.includes(did),
			directoryHref: (did) => (did === 'did:plc:bo' ? '/directory/bo.test' : null),
			posts: new Map([[mine, 'My post about tea']]),
			offset: 0
		});
		expect(notes.map((x) => [x.kind, x.who.map((w) => w.name), x.subject ?? null])).toEqual([
			['reply', ['cy.test'], null],
			['like', ['Ada', 'bo.test'], 'My post about tea'],
			['repost', ['cy.test'], 'My post about tea'],
			['follow', ['bo.test'], null]
		]);
		const [reply, like, , follow] = notes;
		expect(reply.quote).toBe('Nice one');
		expect(reply.href).toBe(`/feed?post=did:plc:cy/3reply${NOW - 30 * 60_000}`);
		expect(like.href).toBe('/feed?post=did:plc:me/3mine');
		expect(like.count).toBe(2);
		expect(follow.href).toBe('/directory/bo.test');
		expect(notes.every((x) => x.source === 'bluesky' && x.personal)).toBe(true);
	});

	it('sends a follow from outside the Directory to their profile', () => {
		const notes = blueskyNotes(
			readItems({ notifications: [n('follow', 'did:plc:cy', NOW)] }, NOW),
			{
				inCluster: () => true
			}
		);
		expect(notes[0].href).toBe('https://bsky.app/profile/did:plc:cy');
	});

	it('knows a post’s page in the Feed', () => {
		expect(feedHref(mine)).toBe('/feed?post=did:plc:me/3mine');
		expect(feedHref('at://did:plc:me/app.bsky.feed.like/3x')).toBeNull();
		expect(feedHref(undefined)).toBeNull();
	});
});
