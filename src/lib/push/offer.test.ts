import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Messaged } from '#lib/dm/dm.ts';
import { decided, keepsOut, waysFor, type Stands } from './offer.ts';

/** When a member is offered notifications, what they can choose from, and what each answer does. */

const fake = vi.hoisted(() => ({
	path: '/',
	account: { did: 'did:plc:me' as string | null, status: 'in' },
	known: true,
	tour: {
		record: {} as { notices?: string },
		answerNotices() {
			this.record = { notices: 'now' };
		}
	},
	push: {
		reach: 'yes',
		state: 'off',
		error: null as string | null,
		turnOn: async (_: readonly string[]) => {}
	},
	/** Whether they are back from their server with a choice still to be asked for. */
	choosing: false,
	from: 'news.example.com' as string | null,
	/** What the consumer answers, to a look and then to each ask. */
	answers: [] as (unknown | null)[],
	asked: [] as (readonly string[])[]
}));

vi.mock('$app/state', () => ({
	page: {
		get url() {
			return { pathname: fake.path };
		}
	}
}));
vi.mock('#lib/atproto/account.svelte.ts', () => ({ account: fake.account }));
vi.mock('#lib/tour/guide.svelte.ts', () => ({
	guide: {
		get known() {
			return fake.known;
		}
	}
}));
vi.mock('#lib/tour/tour.svelte.ts', () => ({ tour: fake.tour }));
vi.mock('./push.svelte.ts', () => ({ push: fake.push }));
vi.mock('#lib/dm/dm.svelte.ts', () => ({
	choosing: () => fake.choosing,
	Messages: class {
		from: string | null = null;
		now: unknown = null;
		error = null;
		async start(did: string | null) {
			this.now = null;
			await Promise.resolve();
			this.from = did ? fake.from : null;
			this.now = did ? (fake.answers.shift() ?? null) : null;
		}
		async choose(kinds: readonly string[]) {
			fake.asked.push(kinds);
			this.now = fake.answers.shift() ?? this.now;
		}
	}
}));

const { Offer } = await import('./offer.svelte.ts');

const nothing: Messaged = { kinds: [], standing: 'new' };
const stands = (over: Partial<Stands> = {}): Stands => ({
	from: 'news.example.com',
	now: nothing,
	reach: 'yes',
	state: 'off',
	...over
});

describe('what the card has to offer', () => {
	it('is a Bluesky message first, and this device where the browser can', () => {
		expect(waysFor(stands())).toEqual(['bluesky', 'device']);
		expect(waysFor(stands({ from: null }))).toEqual(['device']);
		expect(waysFor(stands({ now: null }))).toEqual(['device']);
		expect(waysFor(stands({ state: 'blocked' }))).toEqual(['bluesky']);
		expect(waysFor(stands({ reach: 'install', state: 'unavailable', from: null }))).toEqual([]);
	});

	it('is nothing to someone who has some already, or replied STOP', () => {
		expect(decided(stands())).toBe(false);
		expect(decided(stands({ state: 'on' }))).toBe(true);
		expect(decided(stands({ now: { kinds: ['announcements'], standing: 'follow' } }))).toBe(true);
		expect(decided(stands({ now: { kinds: [], standing: 'stopped' } }))).toBe(true);
	});

	it('keeps out of signing in, a game, and the settings themselves', () => {
		for (const path of ['/oauth/callback', '/arcade/snake', '/settings/notifications']) {
			expect(keepsOut(path), path).toBe(true);
		}
		for (const path of ['/', '/arcade', '/chat', '/settings', '/settings/rooms']) {
			expect(keepsOut(path), path).toBe(false);
		}
	});
});

describe('offering notifications', () => {
	beforeEach(() => {
		Object.assign(fake, {
			path: '/',
			known: true,
			choosing: false,
			from: 'news.example.com',
			answers: [nothing],
			asked: []
		});
		fake.account.did = 'did:plc:me';
		fake.tour.record = {};
		Object.assign(fake.push, { reach: 'yes', state: 'off', error: null });
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('waits until it knows how things stand, and is asked once', async () => {
		const offer = new Offer();
		const looking = offer.look('did:plc:me');
		expect(offer.due).toBe(false);
		await looking;
		expect(offer.due).toBe(true);
		offer.up = true;
		offer.close();
		expect(fake.tour.record.notices).toBeTruthy();
		expect(offer.first).toBe(false);
		expect(fake.asked).toEqual([]);
	});

	it('is not made to someone who isn’t a member, or whose settings haven’t been read', async () => {
		fake.known = false;
		const offer = new Offer();
		await offer.look('did:plc:me');
		expect(offer.due).toBe(false);
	});

	it('counts someone who has them already as having answered', async () => {
		fake.answers = [{ kinds: ['announcements'], standing: 'ok' }];
		const offer = new Offer();
		await offer.look('did:plc:me');
		expect(offer.due).toBe(false);
		offer.settled();
		expect(fake.tour.record.notices).toBeTruthy();
	});

	it('is done once Bluesky lets a message through', async () => {
		const offer = new Offer();
		await offer.look('did:plc:me');
		offer.up = true;
		fake.answers = [{ kinds: ['mentions'], standing: 'ok' }];
		await offer.turnOn('bluesky', ['mentions']);
		expect(fake.asked).toEqual([['mentions']]);
		expect(offer.up).toBe(false);
		expect(fake.tour.record.notices).toBeTruthy();
	});

	it('stays up while something is in the way, and tries again with the same', async () => {
		const offer = new Offer();
		await offer.look('did:plc:me');
		offer.up = true;
		fake.answers = [
			{ kinds: ['mentions'], standing: 'follow' },
			{ kinds: ['mentions'], standing: 'ok' }
		];
		await offer.turnOn('bluesky', ['mentions']);
		expect(offer.up).toBe(true);
		offer.settled();
		expect(fake.tour.record.notices).toBeUndefined();
		await offer.again();
		expect(fake.asked).toEqual([['mentions'], ['mentions']]);
		expect(offer.up).toBe(false);
	});

	it('comes back up when they are back from their server, and finishes', async () => {
		fake.choosing = true;
		fake.answers = [{ kinds: ['mentions'], standing: 'follow' }];
		const offer = new Offer();
		const looking = offer.look('did:plc:me');
		expect(offer.due).toBe(true);
		offer.up = true;
		await looking;
		expect(offer.up).toBe(true);
		expect(offer.tried).toBe(true);
	});

	it('stays up when the browser says no to this device', async () => {
		const offer = new Offer();
		await offer.look('did:plc:me');
		offer.up = true;
		vi.spyOn(fake.push, 'turnOn').mockImplementation(async () => {
			fake.push.state = 'blocked';
		});
		await offer.turnOn('device', ['announcements']);
		expect(offer.up).toBe(true);
		expect(offer.ways).toEqual(['bluesky']);
		vi.spyOn(fake.push, 'turnOn').mockImplementation(async () => {
			fake.push.state = 'on';
		});
		await offer.turnOn('device', ['announcements']);
		expect(offer.up).toBe(false);
	});
});
