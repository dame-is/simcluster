import { describe, expect, it } from 'vitest';
import { uriOf } from '#lib/atproto/addresses.ts';
import { COLLECTIONS } from '#lib/atproto/config.ts';
import type { Label } from '#lib/atproto/labels.ts';
import { timeAhead } from '#lib/data/text.ts';
import {
	PIN_SPANS,
	pinLine,
	pinnedFirst,
	pinnedUntil,
	pinnedWhere,
	pinOnOf,
	pinsOf,
	pinsOn,
	readPinFor,
	untilOf
} from './pins.ts';

const NOW = Date.parse('2026-12-21T12:00:00.000Z');
const HOUR = 3_600_000;
const ADA = 'did:plc:ada';

const line = uriOf(ADA, COLLECTIONS.message, '3laaaaaaaaa22');
const thread = uriOf(ADA, COLLECTIONS.thread, '3lbbbbbbbbb22');
const reply = uriOf(ADA, COLLECTIONS.reply, '3lccccccccc22');
const poll = uriOf(ADA, COLLECTIONS.poll, '3lddddddddd22');

const label = (uri: string, at: number, extra: Partial<Label> = {}): Label => ({
	rkey: `k${at}`,
	uri,
	val: 'pin',
	at,
	...extra
});

describe('pinsOf', () => {
	it('reads what is pinned, and what kind of thing it is, latest pinned first', () => {
		const pins = pinsOf([
			label(line, NOW - 3 * HOUR),
			label(thread, NOW - HOUR, { expires: NOW + HOUR }),
			label(reply, NOW - 2 * HOUR),
			label(poll, NOW - 4 * HOUR, { expires: NOW + 24 * HOUR })
		]);
		expect(pins.map((pin) => [pin.on, pin.id, pin.until])).toEqual([
			['thread', `${ADA}/3lbbbbbbbbb22`, NOW + HOUR],
			['reply', `${ADA}/3lccccccccc22`, null],
			['message', `${ADA}/3laaaaaaaaa22`, null],
			['poll', `${ADA}/3lddddddddd22`, NOW + 24 * HOUR]
		]);
	});

	it('leaves out other labels, and pins on things that cannot be pinned', () => {
		const answer = uriOf(ADA, COLLECTIONS.answer, '3leeeeeeeee22');
		expect(
			pinsOf([
				label(line, NOW, { val: '!hide' }),
				label(answer, NOW),
				label('not a uri', NOW),
				label(`did:plc:someone`, NOW)
			])
		).toEqual([]);
	});

	it('makes one pin of two labels on one thing, as long as the longer', () => {
		const [timed] = pinsOf([
			label(line, NOW - HOUR, { expires: NOW + HOUR }),
			label(line, NOW, { expires: NOW + 3 * HOUR, rkey: 'b' })
		]);
		expect(timed).toMatchObject({ at: NOW, until: NOW + 3 * HOUR, rkeys: [`k${NOW - HOUR}`, 'b'] });

		const [open] = pinsOf([
			label(line, NOW - HOUR),
			label(line, NOW, { expires: NOW + HOUR, rkey: 'b' })
		]);
		expect(open.until).toBe(null);
	});
});

describe('pinOnOf', () => {
	it('knows what can be pinned, and says where it goes', () => {
		expect([line, thread, reply, poll].map(pinOnOf)).toEqual([
			'message',
			'thread',
			'reply',
			'poll'
		]);
		expect(pinnedWhere('poll')).toBe('to the top of the polls');
		expect(pinOnOf(uriOf(ADA, COLLECTIONS.answer, '3leeeeeeeee22'))).toBe(null);
		expect(pinOnOf('not a uri')).toBe(null);
	});
});

describe('pinnedFirst', () => {
	const pins = pinsOn(
		pinsOf([
			label(uriOf(ADA, COLLECTIONS.thread, 'c'), NOW - HOUR),
			label(uriOf(ADA, COLLECTIONS.thread, 'e'), NOW),
			label(uriOf(ADA, COLLECTIONS.message, 'a'), NOW)
		]),
		'thread'
	);
	const ids = ['a', 'b', 'c', 'd', 'e'].map((k) => `${ADA}/${k}`);

	it('puts the pinned first, latest pinned first, and leaves the rest in their order', () => {
		expect(pinnedFirst(ids, (id) => id, pins).map((id) => id.slice(-1))).toEqual([
			'e',
			'c',
			'a',
			'b',
			'd'
		]);
	});

	it('changes nothing when nothing of that kind is pinned', () => {
		expect(pinnedFirst(ids, (id) => id, new Map())).toEqual(ids);
		expect(pins.has(`${ADA}/a`)).toBe(false);
	});
});

describe('how long', () => {
	it('works out when a pin comes down', () => {
		expect(PIN_SPANS.map((span) => untilOf(span.for, NOW))).toEqual([
			NOW + HOUR,
			NOW + 24 * HOUR,
			NOW + 7 * 24 * HOUR,
			null
		]);
		expect(untilOf({ kind: 'until', at: NOW + 5 }, NOW)).toBe(NOW + 5);
		expect(untilOf({ kind: 'until', at: NOW }, NOW)).toBeNaN();
	});

	it('reads a kept choice back, and nothing else', () => {
		for (const span of PIN_SPANS)
			expect(readPinFor(JSON.parse(JSON.stringify(span.for)))).toEqual(span.for);
		expect(readPinFor({ kind: 'until', at: NOW })).toEqual({ kind: 'until', at: NOW });
		for (const bad of [
			null,
			1,
			'open',
			{},
			{ kind: 'for', ms: -1 },
			{ kind: 'for' },
			{ kind: 'until', at: 'x' }
		]) {
			expect(readPinFor(bad)).toBe(null);
		}
	});

	it('says how long a pin lasts', () => {
		const until = NOW + HOUR;
		expect(pinLine({ until: null }, NOW)).toBe('Pinned');
		expect(pinLine({ until }, NOW)).toBe(`Pinned until ${timeAhead(until, NOW)}`);
		expect(pinnedUntil(null, NOW)).toBe('until unpinned');
	});
});
