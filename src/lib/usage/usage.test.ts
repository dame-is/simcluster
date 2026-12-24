import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { PushServerError } from '#lib/push/registry.ts';
import { CLOSED_ROOMS, ROOMS } from '#lib/rooms.ts';
import { Counter, type Kept } from './counter.ts';
import { placeOf, readCounted, visit, whoIs, type Counted, type Visit } from './usage.ts';

const NOON = Date.parse('2026-12-24T12:00:00Z');
const HOUR = 3_600_000;

describe('where a page is', () => {
	it('is Home, a room by its id, or elsewhere', () => {
		expect(placeOf('/')).toBe('home');
		expect(placeOf('/chat')).toBe('chat');
		expect(placeOf('/arcade/circle')).toBe('arcade');
		expect(placeOf('/create/music')).toBe('whiteboard');
		expect(placeOf('/photos')).toBe('photos');
		expect(placeOf('/about')).toBe('elsewhere');
		expect(placeOf('/settings/presence')).toBe('elsewhere');
	});

	it('says no more of a page in a room than the room', () => {
		expect(placeOf('/directory/someone.example.com')).toBe('directory');
	});

	it('is nowhere on the way back from signing in', () => {
		expect(placeOf('/oauth/callback')).toBeNull();
	});

	// A new room goes in site_places() in a new migration: read that file here from then on.
	it('is always a place the database counts', () => {
		const sql = readFileSync('consumer/sql/014_pairwise_room.sql', 'utf8');
		const list = /function simcluster\.site_places.*?array\[(.*?)\]/s.exec(sql)![1];
		const places = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
		const rooms = [...ROOMS, ...CLOSED_ROOMS].map((room) => room.id);
		expect(places.sort()).toEqual(['site', 'home', 'elsewhere', ...rooms].sort());
	});
});

describe('who someone counts as', () => {
	it('is a member or a visitor, once that is known', () => {
		expect(whoIs('member')).toBe('member');
		expect(whoIs('out')).toBe('visitor');
		expect(whoIs('outsider')).toBe('visitor');
		expect(whoIs('checking')).toBeNull();
		expect(whoIs('unknown')).toBeNull();
	});
});

describe('a visit', () => {
	it('is the first of the day and the month, then neither', () => {
		const first = visit(['site', 'chat'], 'member', null, NOON);
		expect(first.visits).toEqual([
			{ place: 'site', who: 'member', day: true, month: true },
			{ place: 'chat', who: 'member', day: true, month: true }
		]);
		const again = visit(['chat'], 'member', first.counted, NOON + HOUR);
		expect(again.visits).toEqual([{ place: 'chat', who: 'member', day: false, month: false }]);
	});

	it('is a first again the next day, and the next month', () => {
		const { counted } = visit(['chat'], 'member', null, NOON);
		const next = visit(['chat'], 'member', counted, NOON + 24 * HOUR);
		expect(next.visits[0]).toMatchObject({ day: true, month: false });
		expect(next.counted.today).toEqual(['member chat']);
		const january = visit(['chat'], 'member', next.counted, Date.parse('2027-01-01T00:00:00Z'));
		expect(january.visits[0]).toMatchObject({ day: true, month: true });
		expect(january.counted).toEqual({
			day: '2027-01-01',
			today: ['member chat'],
			month: '2027-01',
			thisMonth: ['member chat']
		});
	});

	it('counts someone who signs in as a visitor and as a member', () => {
		const { counted } = visit(['site'], 'visitor', null, NOON);
		expect(visit(['site'], 'member', counted, NOON).visits[0].day).toBe(true);
	});
});

describe('what the browser kept', () => {
	it('is read back, and anything else is nothing', () => {
		const { counted } = visit(['chat'], 'member', null, NOON);
		expect(readCounted(JSON.stringify(counted))).toEqual(counted);
		for (const bad of [null, '', 'null', '7', '{', '{"day":"x"}', '[]']) {
			expect(readCounted(bad), String(bad)).toBeNull();
		}
		expect(readCounted(JSON.stringify({ ...counted, today: [1] }))).toBeNull();
	});
});

describe('the counter', () => {
	function tab(options: { on?: boolean; keeps?: boolean; kept?: { now: Counted | null } } = {}) {
		const { on = true, keeps = true, kept = { now: null } } = options;
		const store: Kept = {
			read: () => kept.now,
			write: (counted) => {
				if (keeps) kept.now = counted;
				return keeps;
			}
		};
		const send = vi.fn(async (_: Visit[]) => {});
		return { counter: new Counter(on, store, send), send, kept };
	}

	it('counts the site once a page load, and each room as it is come to', async () => {
		const { counter, send } = tab();
		await counter.open('home', 'visitor', NOON);
		await counter.open('chat', 'visitor', NOON);
		await counter.open('chat', 'visitor', NOON);
		await counter.open('home', 'visitor', NOON);
		expect(send.mock.calls.map(([visits]) => visits.map((v) => `${v.place} ${v.day}`))).toEqual([
			['site true', 'home true'],
			['chat true'],
			['home false']
		]);
	});

	it('is one browser over two tabs', async () => {
		const one = tab();
		await one.counter.open('chat', 'member', NOON);
		const two = tab({ kept: one.kept });
		await two.counter.open('chat', 'member', NOON);
		expect(two.send.mock.calls[0][0].every((v) => !v.day && !v.month)).toBe(true);
	});

	it('counts the visit but not the browser where nothing can be kept', async () => {
		const { counter, send } = tab({ keeps: false });
		await counter.open('chat', 'member', NOON);
		expect(send.mock.calls[0][0]).toHaveLength(2);
		expect(send.mock.calls[0][0].every((v) => !v.day && !v.month)).toBe(true);
	});

	it('sends nothing but where, which of the two, and whether it is a first', async () => {
		const { counter, send } = tab();
		await counter.open('chat', 'member', NOON);
		for (const one of send.mock.calls[0][0]) {
			expect(Object.keys(one).sort()).toEqual(['day', 'month', 'place', 'who']);
		}
	});

	it('is quiet when it is off', async () => {
		const { counter, send, kept } = tab({ on: false });
		await counter.open('chat', 'member', NOON);
		expect(send).not.toHaveBeenCalled();
		expect(kept.now).toBeNull();
	});

	it('stops asking a database that can’t count, and goes on after any other failure', async () => {
		const { counter, send } = tab();
		send.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		await counter.open('chat', 'member', NOON);
		send.mockRejectedValueOnce(new PushServerError('Not found', 404));
		await counter.open('polls', 'member', NOON);
		await counter.open('map', 'member', NOON);
		expect(send).toHaveBeenCalledTimes(2);
	});
});
