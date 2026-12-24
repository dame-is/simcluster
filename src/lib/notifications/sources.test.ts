import { describe, expect, it } from 'vitest';
import { ANNOUNCEMENT } from '#lib/atproto/config.ts';
import { makeAnnouncement, readAnnouncements } from './announce.ts';
import { ANNOUNCEMENT_MAX, announcementNotes, announcementProblem } from './announcements.ts';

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

	it('marks the ones the person dismissed, and leaves them in', () => {
		const list = readAnnouncements(
			ANNOUNCER,
			{ records: [rec('3a', { text: 'One' }), rec('3b', { text: 'Two' })] },
			NOW
		);
		const notes = announcementNotes(list, (id) => ({ id, name: 'The mods' }), [uri('3b')]);
		expect(notes.map((n) => [n.quote, n.dismissed ?? false])).toEqual([
			['One', false],
			['Two', true]
		]);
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
