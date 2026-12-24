import { describe, expect, it } from 'vitest';
import { PREFERENCES } from '#lib/atproto/config.ts';
import { hiddenAt, isEmpty, later, merge, prefsOf, recordOf } from './prefs.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');

describe('prefsOf', () => {
	it('reads the choices it knows', () => {
		expect(
			prefsOf({
				$type: PREFERENCES,
				presence: 'hidden',
				theme: 'dark',
				palette: 'mono',
				blueskyClient: 'bluesky',
				updatedAt: '2026-12-20T12:00:00.000Z'
			})
		).toEqual({ presence: 'hidden', theme: 'dark', palette: 'mono', blueskyClient: 'bluesky' });
	});

	it('reads what it does not know as not chosen', () => {
		expect(
			prefsOf({
				presence: 'invisible',
				theme: 'sepia',
				palette: 42,
				blueskyClient: 'not-an-app',
				future: 'thing'
			})
		).toEqual({});
		expect(prefsOf(null)).toEqual({});
		expect(prefsOf('dark')).toEqual({});
	});

	it('reads whether their Bluesky notifications show', () => {
		expect(prefsOf({ blueskyNotifications: 'hide' })).toEqual({ blueskyNotifications: 'hide' });
		expect(prefsOf({ blueskyNotifications: 'show' })).toEqual({ blueskyNotifications: 'show' });
		expect(prefsOf({ blueskyNotifications: true })).toEqual({});
	});

	it('reads whether people they mute are hidden', () => {
		expect(prefsOf({ mutes: 'show' })).toEqual({ mutes: 'show' });
		expect(prefsOf({ mutes: 'hide' })).toEqual({ mutes: 'hide' });
		expect(prefsOf({ mutes: 'sometimes' })).toEqual({});
		expect(prefsOf({ mutes: true })).toEqual({});
	});
});

describe('merge', () => {
	it('lets what is laid over win, and leaves the rest', () => {
		expect(merge({ theme: 'dark', palette: 'mono' }, { theme: 'light' })).toEqual({
			theme: 'light',
			palette: 'mono'
		});
		expect(merge({ theme: 'dark' }, { theme: undefined })).toEqual({ theme: 'dark' });
	});

	it('knows when nothing is chosen', () => {
		expect(isEmpty({})).toBe(true);
		expect(isEmpty({ presence: undefined })).toBe(true);
		expect(isEmpty({ presence: 'shown' })).toBe(false);
	});
});

describe('recordOf', () => {
	it('writes whether people they mute are hidden, and keeps it when other things change', () => {
		const shown = recordOf(null, { mutes: 'show' }, NOW);
		expect(shown.mutes).toBe('show');
		expect(recordOf(shown, { theme: 'dark' }, NOW).mutes).toBe('show');
	});

	it('puts the change over the record there, and dates it', () => {
		expect(
			recordOf(
				{ $type: PREFERENCES, theme: 'dark', updatedAt: '2026-01-01T00:00:00.000Z' },
				{ presence: 'hidden' },
				NOW
			)
		).toEqual({
			$type: PREFERENCES,
			theme: 'dark',
			presence: 'hidden',
			updatedAt: '2026-12-20T12:00:00.000Z'
		});
	});

	it('keeps choices a newer copy of the site made', () => {
		const record = recordOf({ theme: 'dark', fontSize: 'large' }, { theme: 'light' }, NOW);
		expect(record).toMatchObject({ theme: 'light', fontSize: 'large' });
	});

	it('starts from nothing the first time', () => {
		expect(recordOf(null, { theme: 'light' }, NOW)).toEqual({
			$type: PREFERENCES,
			theme: 'light',
			updatedAt: '2026-12-20T12:00:00.000Z'
		});
	});
});

describe('the app Bluesky links open in', () => {
	it('keeps asking each time as a choice', () => {
		expect(prefsOf({ blueskyClient: 'ask' })).toEqual({ blueskyClient: 'ask' });
	});

	it('takes a choice out of the record when it is set to null', () => {
		const record = recordOf(
			{ $type: PREFERENCES, blueskyClient: 'mu', theme: 'dark' },
			{ blueskyClient: null },
			NOW
		);
		expect(record).not.toHaveProperty('blueskyClient');
		expect(record.theme).toBe('dark');
	});

	it('lets a null laid over win, and counts it as a change', () => {
		expect(merge({ blueskyClient: 'mu' }, { blueskyClient: null })).toEqual({
			blueskyClient: null
		});
		expect(isEmpty({ blueskyClient: null })).toBe(false);
	});
});

describe('how far notifications have been read', () => {
	const EARLY = '2026-12-19T10:00:00.000Z';
	const LATE = '2026-12-20T10:00:00.000Z';

	it('is read when it is a date, and not otherwise', () => {
		expect(prefsOf({ notificationsSeen: LATE })).toEqual({ notificationsSeen: LATE });
		expect(prefsOf({ notificationsSeen: 'yesterday' })).toEqual({});
		expect(prefsOf({ notificationsSeen: 12 })).toEqual({});
	});

	it('takes the later of two, whichever side it is on', () => {
		expect(later(EARLY, LATE)).toBe(LATE);
		expect(later(LATE, EARLY)).toBe(LATE);
		expect(later(undefined, EARLY)).toBe(EARLY);
		expect(later(EARLY, undefined)).toBe(EARLY);
		expect(merge({ notificationsSeen: LATE }, { notificationsSeen: EARLY })).toEqual({
			notificationsSeen: LATE
		});
		expect(merge({ notificationsSeen: EARLY }, { notificationsSeen: LATE })).toEqual({
			notificationsSeen: LATE
		});
	});

	it('is never written back to an earlier date than the record holds', () => {
		const record = recordOf(
			{ $type: PREFERENCES, notificationsSeen: LATE, updatedAt: EARLY },
			{ notificationsSeen: EARLY, theme: 'dark' },
			NOW
		);
		expect(record.notificationsSeen).toBe(LATE);
		expect(record.theme).toBe('dark');
		expect(
			recordOf({ $type: PREFERENCES, updatedAt: EARLY }, { notificationsSeen: LATE }, NOW)
				.notificationsSeen
		).toBe(LATE);
	});
});

describe('announcements dismissed', () => {
	const uri = (rkey: string) => `at://did:plc:announcer/net.simcluster.announcement/${rkey}`;

	it('are read when they are a list of announcements, and not otherwise', () => {
		expect(prefsOf({ announcementsDismissed: [uri('3a')] })).toEqual({
			announcementsDismissed: [uri('3a')]
		});
		expect(prefsOf({ announcementsDismissed: uri('3a') })).toEqual({});
		expect(prefsOf({ announcementsDismissed: ['all of them', 4, uri('3a')] })).toEqual({
			announcementsDismissed: [uri('3a')]
		});
	});

	it('are put together, whichever side each is on', () => {
		const a = { announcementsDismissed: [uri('3a')] };
		const b = { announcementsDismissed: [uri('3b')], theme: 'dark' as const };
		const both = [uri('3b'), uri('3a')];
		expect(merge(a, b)).toEqual({ announcementsDismissed: both, theme: 'dark' });
		expect(merge(b, a)).toEqual({ announcementsDismissed: both, theme: 'dark' });
	});

	it('are never brought back by a device that dismissed fewer', () => {
		const record = recordOf(
			{ $type: PREFERENCES, announcementsDismissed: [uri('3b'), uri('3a')] },
			{ announcementsDismissed: [uri('3c')] },
			NOW
		);
		expect(record.announcementsDismissed).toEqual([uri('3c'), uri('3b'), uri('3a')]);
	});

	it('are left as they are by a change to something else', () => {
		const announcementsDismissed = [uri('3a')];
		const record = recordOf({ announcementsDismissed }, { theme: 'dark' }, NOW);
		expect(record.announcementsDismissed).toBe(announcementsDismissed);
	});
});

describe('hiding for a while', () => {
	const UNTIL = '2026-12-20T13:00:00.000Z';

	it('reads a time to be hidden until when it is a date, and not otherwise', () => {
		expect(prefsOf({ presence: 'hidden', presenceUntil: UNTIL })).toEqual({
			presence: 'hidden',
			presenceUntil: UNTIL
		});
		expect(prefsOf({ presence: 'hidden', presenceUntil: 'soon' })).toEqual({ presence: 'hidden' });
	});

	it('takes the time out of the record when it is set to null', () => {
		const record = recordOf(
			{ $type: PREFERENCES, presence: 'hidden', presenceUntil: UNTIL, updatedAt: UNTIL },
			{ presence: 'hidden', presenceUntil: null },
			NOW
		);
		expect(record.presence).toBe('hidden');
		expect('presenceUntil' in record).toBe(false);
	});

	it('is hidden until the time runs out, or for good without one', () => {
		const until = Date.parse(UNTIL);
		expect(hiddenAt('hidden', until, until - 1)).toBe(true);
		expect(hiddenAt('hidden', until, until)).toBe(false);
		expect(hiddenAt('hidden', null, until * 2)).toBe(true);
		expect(hiddenAt('shown', until, until - 1)).toBe(false);
		expect(hiddenAt(undefined, null, NOW)).toBe(false);
	});
});

describe('a status', () => {
	const UNTIL = '2026-12-20T13:00:00.000Z';

	it('is read when it is one, and not otherwise', () => {
		expect(prefsOf({ status: { emoji: '🎧', text: ' Records ', until: UNTIL } })).toEqual({
			status: { emoji: '🎧', text: 'Records', until: UNTIL }
		});
		expect(prefsOf({ status: { emoji: '🌴' } })).toEqual({ status: { emoji: '🌴' } });
		expect(prefsOf({ status: { text: 'no emoji' } })).toEqual({});
		expect(prefsOf({ status: { emoji: '🎧', text: 'x'.repeat(61) } })).toEqual({});
	});

	it('is set over what was there, and taken out when it is set to null', () => {
		const status = { emoji: '🎧', text: 'Records' };
		const record = recordOf({ $type: PREFERENCES, theme: 'dark' }, { status }, NOW);
		expect(record).toMatchObject({ theme: 'dark', status });
		const cleared = recordOf(record, { status: null }, NOW);
		expect('status' in cleared).toBe(false);
		expect(cleared.theme).toBe('dark');
		expect(isEmpty({ status: null })).toBe(false);
	});
});

describe('when each room was looked at', () => {
	const EARLY = '2026-12-19T10:00:00.000Z';
	const LATE = '2026-12-20T10:00:00.000Z';
	const NEXT_YEAR = '2027-12-20T10:00:00.000Z';

	it('is read when it is a record of looking, and not otherwise', () => {
		const roomsLooked = { since: EARLY, rooms: [{ room: 'chat', at: LATE }] };
		expect(prefsOf({ roomsLooked })).toEqual({ roomsLooked });
		expect(prefsOf({ roomsLooked: 'chat' })).toEqual({});
		expect(prefsOf({ roomsLooked: { rooms: [{ room: 'chat', at: 'now' }] } })).toEqual({});
	});

	it('takes the later look at each room, whichever side it is on', () => {
		const a = { roomsLooked: { rooms: [{ room: 'chat', at: LATE }] } };
		const b = {
			roomsLooked: {
				rooms: [
					{ room: 'chat', at: EARLY },
					{ room: 'polls', at: EARLY }
				]
			}
		};
		const both = {
			roomsLooked: {
				rooms: [
					{ room: 'chat', at: LATE },
					{ room: 'polls', at: EARLY }
				]
			}
		};
		expect(merge(a, b)).toEqual(both);
		expect(merge(b, a)).toEqual(both);
	});

	it('is never written back to an earlier look than the record holds', () => {
		const record = recordOf(
			{
				$type: PREFERENCES,
				updatedAt: EARLY,
				roomsLooked: {
					rooms: [
						{ room: 'chat', at: LATE },
						{ room: 'garden', at: EARLY }
					]
				}
			},
			{ roomsLooked: { rooms: [{ room: 'chat', at: EARLY }] } },
			NOW
		);
		// The garden is a room this copy does not know: it stays.
		expect(record.roomsLooked).toEqual({
			rooms: [
				{ room: 'chat', at: LATE },
				{ room: 'garden', at: EARLY }
			]
		});
	});

	it('lets a look dated next year go when it is written', () => {
		const record = recordOf(
			{
				$type: PREFERENCES,
				updatedAt: EARLY,
				roomsLooked: { rooms: [{ room: 'chat', at: NEXT_YEAR }] }
			},
			{ roomsLooked: { rooms: [{ room: 'chat', at: LATE }] } },
			NOW
		);
		expect(record.roomsLooked).toEqual({ rooms: [{ room: 'chat', at: LATE }] });
	});

	it('is left as it is by a change to something else', () => {
		const roomsLooked = { rooms: [{ room: 'chat', at: NEXT_YEAR }], extra: true };
		const record = recordOf(
			{ $type: PREFERENCES, updatedAt: EARLY, roomsLooked },
			{ theme: 'dark' },
			NOW
		);
		expect(record.roomsLooked).toBe(roomsLooked);
	});
});

describe('how far round the tour', () => {
	const EARLY = '2026-12-20T09:00:00.000Z';
	const LATE = '2026-12-20T11:00:00.000Z';

	it('is read when it is a record of the tour, and not otherwise', () => {
		const tour = { rooms: ['chat'], tasks: ['chat'], greeted: EARLY };
		expect(prefsOf({ tour })).toEqual({ tour });
		expect(prefsOf({ tour: 'chat' })).toEqual({});
	});

	it('puts two together, whichever side each is on', () => {
		const a = { tour: { rooms: ['chat'], tasks: [], putAway: LATE } };
		const b = { tour: { rooms: ['map'], tasks: ['vote'], putAway: EARLY } };
		const want = { rooms: ['chat', 'map'], tasks: ['vote'], putAway: LATE };
		expect(merge(a, b).tour).toEqual(want);
		expect(merge(b, a).tour).toEqual(want);
	});

	it('never loses what the record holds when it is written', () => {
		const record = recordOf(
			{ tour: { rooms: ['chat', 'cellar'], tasks: ['chat'], greeted: EARLY } },
			{ tour: { rooms: ['map'], tasks: [] } },
			NOW
		);
		expect(record.tour).toEqual({
			rooms: ['cellar', 'chat', 'map'],
			tasks: ['chat'],
			greeted: EARLY
		});
	});

	it('is left as it is by a change to something else', () => {
		const tour = { rooms: ['chat'], tasks: [] };
		expect(recordOf({ tour }, { theme: 'dark' }, NOW).tour).toEqual(tour);
	});
});

describe('which rooms are watched', () => {
	const muted = { rooms: [{ room: 'arcade', mode: 'mute' as const }] };

	it('is read when it is choices for the rooms, and not otherwise', () => {
		expect(prefsOf({ roomNews: muted })).toEqual({ roomNews: muted });
		expect(prefsOf({ roomNews: { pulls: false, rooms: [] } })).toEqual({
			roomNews: { pulls: false, rooms: [] }
		});
		expect(prefsOf({ roomNews: 'mute' })).toEqual({});
	});

	it('is a choice, so what is laid over wins whole', () => {
		const off = { pulls: false as const, rooms: [] };
		expect(merge({ roomNews: muted }, { roomNews: off }).roomNews).toEqual(off);
		expect(merge({ roomNews: muted }, { theme: 'dark' }).roomNews).toEqual(muted);
	});

	it('is written whole, and left as it is by a change to something else', () => {
		const record = recordOf({ roomNews: muted }, { roomNews: { rooms: [] } }, NOW);
		expect(record.roomNews).toEqual({ rooms: [] });
		expect(recordOf({ roomNews: muted }, { theme: 'dark' }, NOW).roomNews).toEqual(muted);
	});
});

describe('how and when the summary of time away is offered', () => {
	it('is read when it is one of the choices, and not otherwise', () => {
		expect(prefsOf({ awaySummary: 'notification' })).toEqual({ awaySummary: 'notification' });
		expect(prefsOf({ awaySummary: 'off' })).toEqual({ awaySummary: 'off' });
		expect(prefsOf({ awaySummary: 'sometimes' })).toEqual({});
		expect(prefsOf({ awaySummary: 8 })).toEqual({});
		expect(prefsOf({ awayAfter: '24h' })).toEqual({ awayAfter: '24h' });
		expect(prefsOf({ awayAfter: '1h' })).toEqual({});
		expect(prefsOf({ roomMessages: true, roomPushes: 'yes' })).toEqual({ roomMessages: true });
	});

	it('is set over what was there, and left as it is by a change to something else', () => {
		expect(recordOf({ awaySummary: 'card' }, { awaySummary: 'off' }, NOW).awaySummary).toBe('off');
		const kept = recordOf(
			{ awaySummary: 'notification', awayAfter: '24h' },
			{ theme: 'dark' },
			NOW
		);
		expect(kept.awaySummary).toBe('notification');
		expect(kept.awayAfter).toBe('24h');
	});
});
