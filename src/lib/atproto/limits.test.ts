import { describe, expect, it } from 'vitest';
import {
	holdFor,
	Limits,
	limits as heard,
	listen,
	tooMany,
	tooManyToRead,
	waitAfter
} from './limits.ts';
import { own } from './xrpc.ts';

/** What a server says about how much it will still take, and what the site makes of it (./limits.ts). */

const NOW = Date.parse('2026-12-22T12:00:00Z');
const S = 1000;
const MIN = 60 * S;
const PDS = 'https://pds.test';

const answer = (status: number, headers: Record<string, string> = {}, url = `${PDS}/xrpc/x`) => ({
	status,
	headers: new Headers(headers),
	url
});

/** An answer as the reference PDS sends it, its window ending `resets` from now. */
const counted = (left: number, resets = 2 * MIN, status = 200) =>
	answer(status, {
		'RateLimit-Limit': '3000',
		'RateLimit-Remaining': String(left),
		'RateLimit-Reset': String((NOW + resets) / S),
		'RateLimit-Policy': '3000;w=300'
	});

/** A failure as the space library throws it: the status, and the answer it came with. */
const failure = (headers: Record<string, string> = {}, status = 429) =>
	Object.assign(new Error('Rate Limit Exceeded'), { status, response: answer(status, headers) });

describe('holding back', () => {
	it('holds nothing back while a server has room, and makes nothing of one that doesn’t say', () => {
		expect(holdFor(counted(2999), NOW)).toBe(0);
		expect(holdFor(counted(750), NOW)).toBe(0);
		expect(holdFor(answer(200), NOW)).toBeNull();
		expect(holdFor(answer(500), NOW)).toBeNull();
	});

	it('holds back until the server counts afresh once less than a quarter is left', () => {
		expect(holdFor(counted(749), NOW)).toBe(2 * MIN);
		expect(holdFor(counted(0), NOW)).toBe(2 * MIN);
	});

	it('reads the reset as seconds from now where that is how it is given', () => {
		const res = answer(200, {
			'RateLimit-Limit': '100',
			'RateLimit-Remaining': '3',
			'RateLimit-Reset': '40'
		});
		expect(holdFor(res, NOW)).toBe(40 * S);
	});

	it('waits after a refusal for as long as it says, in seconds or by a date', () => {
		expect(holdFor(answer(429, { 'Retry-After': '90' }), NOW)).toBe(90 * S);
		const date = new Date(NOW + 3 * MIN).toUTCString();
		expect(holdFor(answer(429, { 'Retry-After': date }), NOW)).toBe(3 * MIN);
		expect(holdFor(counted(0, 4 * MIN, 429), NOW)).toBe(4 * MIN);
	});

	it('waits a minute after a refusal that doesn’t say, and never more than five', () => {
		expect(holdFor(answer(429), NOW)).toBe(MIN);
		expect(holdFor(answer(429, { 'Retry-After': 'soon' }), NOW)).toBe(MIN);
		expect(holdFor(answer(429, { 'Retry-After': '86400' }), NOW)).toBe(5 * MIN);
		// A clock an hour slow puts the reset an hour off.
		expect(holdFor(counted(3, 60 * MIN), NOW)).toBe(5 * MIN);
	});

	it('doesn’t hold back for a reset gone by, as with a clock that is fast', () => {
		expect(holdFor(counted(3, -MIN), NOW)).toBe(0);
	});
});

describe('what each server last said', () => {
	it('has room until a server says otherwise, and again when its time is up', () => {
		const limits = new Limits();
		expect(limits.spare(PDS, NOW)).toBe(true);
		limits.hear(counted(100), 'GET', NOW);
		expect(limits.spare(PDS, NOW)).toBe(false);
		expect(limits.spare(`${PDS}/`, NOW + 2 * MIN - 1)).toBe(false);
		expect(limits.spare(PDS, NOW + 2 * MIN)).toBe(true);
	});

	it('goes by the latest answer', () => {
		const limits = new Limits();
		limits.hear(answer(429, { 'Retry-After': '200' }), 'GET', NOW);
		expect(limits.spare(PDS, NOW + S)).toBe(false);
		// One that doesn't say leaves it as it was.
		limits.hear(answer(200), 'GET', NOW + S);
		expect(limits.spare(PDS, NOW + S)).toBe(false);
		limits.hear(counted(2990), 'GET', NOW + 2 * S);
		expect(limits.spare(PDS, NOW + 2 * S)).toBe(true);
	});

	it('keeps servers apart, and takes no notice of writes', () => {
		const limits = new Limits();
		limits.hear(counted(0), 'post', NOW);
		expect(limits.spare(PDS, NOW)).toBe(true);
		limits.hear(counted(0), 'GET', NOW);
		expect(limits.spare(PDS, NOW)).toBe(false);
		expect(limits.spare('https://other.test', NOW)).toBe(true);
	});

	it('makes nothing of an answer with no address', () => {
		const limits = new Limits();
		limits.hear({ ...counted(0), url: '' }, 'GET', NOW);
		expect(limits.spare(PDS, NOW)).toBe(true);
		expect(limits.spare('', NOW)).toBe(true);
	});
});

describe('a sign-in', () => {
	it('is listened to, and answers as it did', async () => {
		const low = { ...counted(10), headers: new Headers() };
		const session = {
			server: PDS,
			async fetchHandler(path: string, init?: RequestInit) {
				const res = { ...low, url: this.server + path } as Response;
				res.headers.set('RateLimit-Limit', '3000');
				res.headers.set('RateLimit-Remaining', '10');
				res.headers.set('RateLimit-Reset', '60');
				return Object.assign(res, { asked: init?.method ?? 'GET' });
			}
		};
		listen(session);
		const wrote = await session.fetchHandler('/xrpc/x', { method: 'POST' });
		expect(wrote).toMatchObject({ asked: 'POST' });
		expect(heard.spare(PDS)).toBe(true);
		await session.fetchHandler('/xrpc/x');
		expect(heard.spare(PDS)).toBe(false);
	});
});

describe('after a refusal', () => {
	it('says how long to wait, for too many requests and nothing else', () => {
		expect(waitAfter(failure({ 'Retry-After': '120' }), NOW)).toBe(2 * MIN);
		expect(waitAfter(failure({ 'Retry-After': '3600' }), NOW)).toBe(5 * MIN);
		// It didn't say: whoever asked goes by their own waits.
		expect(waitAfter(failure(), NOW)).toBe(0);
		expect(waitAfter({ status: 429 }, NOW)).toBe(0);
		expect(waitAfter(failure({ 'Retry-After': '120' }, 503), NOW)).toBe(0);
		expect(waitAfter(new TypeError('Failed to fetch'), NOW)).toBe(0);
		expect(waitAfter(null, NOW)).toBe(0);
	});

	it('says when to try again, in words', async () => {
		const at = (seconds: number) => tooMany(failure({ 'Retry-After': String(seconds) }), NOW);
		expect(at(20)).toMatch(/Try again in a minute\.$/);
		expect(at(200)).toMatch(/Try again in about 4 minutes\.$/);
		expect(at(3000)).toMatch(/Try again in about 50 minutes\.$/);
		expect(at(6 * 3600)).toMatch(/Try again in about 6 hours\.$/);
		expect(tooMany({ status: 429 }, NOW)).toMatch(/Try again in a few minutes\.$/);
		// Asked for by hand, as signing for the group's host is, it says the same.
		const session = {
			fetchHandler: async () =>
				new Response('{"error":"RateLimitExceeded"}', {
					status: 429,
					headers: { 'Retry-After': '200' }
				})
		};
		const refused = await own(session, 'com.atproto.server.getServiceAuth').catch((e) => e);
		expect(tooMany(refused, NOW)).toMatch(/Try again in about 4 minutes\.$/);
		expect(tooManyToRead('The rooms', 61 * S)).toMatch(
			/The rooms will be read again in about 2 minutes\.$/
		);
	});
});
