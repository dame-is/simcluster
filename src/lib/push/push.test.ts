import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REGISTER_METHOD, RELAY_METHOD, type Kind } from './config.ts';

/**
 * Turning notifications on, tying the device, coming back from the
 * person's server, and relaying from the rooms, against a pretend browser,
 * account and database.
 */

const KEY =
	'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';

const fake = vi.hoisted(() => {
	const state = {
		member: true,
		account: {
			did: 'did:plc:me' as string | null,
			status: 'in',
			pushing: 'yes' as 'yes' | 'no' | 'unknown',
			session: { did: 'did:plc:me' } as { did: string } | null,
			allowPushing: () => {},
			cannotPush: () => {}
		},
		members: [
			{ did: 'did:plc:me', handle: 'me.example.com' },
			{ did: 'did:plc:bo', handle: 'bo.example.com' }
		],
		own: [] as { method: string; query: Record<string, unknown> }[],
		registered: [] as { kinds: Kind[]; proof?: string; untie?: boolean }[],
		relayed: [] as { proof: string; items: unknown[] }[],
		/** What the database has for the device. */
		standing: null as null | { kinds: Kind[]; did: string | null; checking: boolean; refused: null }
	};
	return state;
});

vi.mock('#lib/atproto/account.svelte.ts', () => ({ account: fake.account }));
vi.mock('#lib/atproto/access.svelte.ts', () => ({
	access: () => ({ kind: fake.member ? 'member' : 'nonmember' })
}));
vi.mock('#lib/atproto/group.svelte.ts', () => ({
	group: {
		get members() {
			return fake.members;
		}
	}
}));
vi.mock('#lib/atproto/xrpc.ts', () => ({
	XrpcError: class extends Error {},
	missingScope: () => false,
	own: async (_session: unknown, method: string, { query }: { query: Record<string, unknown> }) => {
		fake.own.push({ method, query });
		return { token: `token.for.${String(query.lxm)}` };
	}
}));
vi.mock('./registry.ts', () => ({
	register: async (
		_sub: unknown,
		kinds: Kind[],
		options: { proof?: string; untie?: boolean } = {}
	) => {
		fake.registered.push({ kinds: [...kinds], ...options });
		const was = fake.standing;
		fake.standing = {
			kinds: [...kinds],
			did: options.untie ? null : (was?.did ?? null),
			checking: !!options.proof,
			refused: null
		};
		return fake.standing;
	},
	// The consumer checks a waiting proof by the next time the page asks.
	standing: async () => {
		if (fake.standing?.checking)
			fake.standing = { ...fake.standing, did: 'did:plc:me', checking: false };
		return fake.standing;
	},
	unregister: async () => {
		fake.standing = null;
	},
	relay: async (proof: string, items: unknown[]) => {
		fake.relayed.push({ proof, items });
	}
}));

/** A browser that can be sent pushes, and has permission once asked. */
function browser(permission: NotificationPermission = 'default') {
	let sub: object | null = null;
	const made = () => ({
		endpoint: 'https://fcm.googleapis.com/fcm/send/x',
		options: { applicationServerKey: Buffer.from(KEY, 'base64url') },
		toJSON: () => ({
			endpoint: 'https://fcm.googleapis.com/fcm/send/x',
			keys: { p256dh: 'p', auth: 'a' }
		}),
		unsubscribe: async () => true
	});
	const reg = {
		pushManager: {
			getSubscription: async () => sub,
			subscribe: async () => (sub = made())
		}
	};
	const kept = new Map<string, string>();
	const Notification = {
		permission,
		requestPermission: async () => (Notification.permission = 'granted')
	};
	vi.stubGlobal('window', { PushManager: {}, Notification });
	vi.stubGlobal('Notification', Notification);
	vi.stubGlobal('matchMedia', () => ({ matches: false }));
	vi.stubGlobal('navigator', {
		userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0',
		maxTouchPoints: 0,
		serviceWorker: { ready: Promise.resolve(reg) }
	});
	vi.stubGlobal('sessionStorage', {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
		removeItem: (k: string) => void kept.delete(k)
	});
	return { kept, subscribe: () => (sub = made()) };
}

async function fresh() {
	const { Push } = await import('./push.svelte.ts');
	return new Push(KEY);
}

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
	fake.member = true;
	fake.account.pushing = 'yes';
	fake.account.session = { did: 'did:plc:me' };
	fake.account.allowPushing = vi.fn();
	fake.own = [];
	fake.registered = [];
	fake.relayed = [];
	fake.standing = null;
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('turning notifications on', () => {
	it('gives a member the rooms and announcements, and ties the device to them', async () => {
		browser();
		const push = await fresh();
		await push.start();
		expect(push.state).toBe('off');
		const on = push.turnOn();
		await vi.advanceTimersByTimeAsync(5000);
		await on;
		expect(fake.registered.map((r) => r.kinds)).toEqual([
			['announcements'],
			['rooms', 'announcements']
		]);
		expect(fake.registered[1].proof).toBe(`token.for.${REGISTER_METHOD}`);
		expect(fake.own.map((o) => o.query.lxm)).toEqual([REGISTER_METHOD]);
		expect(push.state).toBe('on');
		expect(push.mine).toBe(true);
		expect(push.kinds).toEqual(['rooms', 'announcements']);
	});

	it('gives anyone else announcements, and asks their server for nothing', async () => {
		fake.member = false;
		fake.account.session = null;
		fake.account.status = 'out';
		browser();
		const push = await fresh();
		await push.start();
		await push.turnOn();
		expect(fake.registered.map((r) => r.kinds)).toEqual([['announcements']]);
		expect(fake.own).toEqual([]);
		fake.account.status = 'in';
	});

	it('sends a member to allow it first, then finishes with just what they chose when they come back', async () => {
		fake.account.pushing = 'no';
		const b = browser();
		const push = await fresh();
		await push.start();
		await push.turnOn();
		expect(fake.account.allowPushing).toHaveBeenCalledOnce();
		expect(fake.own).toEqual([]);
		// Meanwhile it keeps what isn't about them.
		expect(fake.registered.at(-1)!.kinds).toEqual(['announcements']);

		// Back from their server: a new page, the same tab.
		fake.account.pushing = 'yes';
		vi.resetModules();
		vi.stubGlobal('sessionStorage', {
			getItem: (k: string) => b.kept.get(k) ?? null,
			setItem: (k: string, v: string) => void b.kept.set(k, v),
			removeItem: (k: string) => void b.kept.delete(k)
		});
		const back = await fresh();
		const started = back.start();
		await vi.advanceTimersByTimeAsync(5000);
		await started;
		expect(fake.registered.at(-1)).toEqual({
			kinds: ['rooms', 'announcements'],
			proof: `token.for.${REGISTER_METHOD}`
		});
		expect(back.mine).toBe(true);
		expect(b.kept.size).toBe(0);
	});

	it('shows blocked when the browser says no', async () => {
		browser('denied');
		const push = await fresh();
		await push.start();
		expect(push.state).toBe('blocked');
	});
});

describe('relaying from the rooms', () => {
	const line = (text: string, rkey = '3lbcdefghij2a') => ({
		kind: 'message' as const,
		id: `did:plc:me/${rkey}`,
		text,
		channel: 'chat' as const,
		parent: null
	});
	const empty = {
		v: 1,
		messages: [],
		threads: [],
		replies: [],
		experiments: [],
		scores: [],
		answers: [],
		answerReplies: [],
		questions: [],
		polls: [],
		comments: [],
		drawings: [],
		notes: [],
		reactions: []
	} as never;

	it('passes on who a line mentions, under one proof for several lines', async () => {
		browser();
		const push = await fresh();
		await push.relayWrite(line('hi @bo.example.com'), empty);
		await push.relayWrite(line('again @bo.example.com', '3lbcdefghij2b'), empty);
		expect(fake.own.map((o) => o.query.lxm)).toEqual([RELAY_METHOD]);
		expect(fake.relayed).toHaveLength(2);
		expect(fake.relayed[0]).toEqual({
			proof: `token.for.${RELAY_METHOD}`,
			items: [
				{
					ref: 'did:plc:me/3lbcdefghij2a',
					to: 'did:plc:bo',
					why: 'mention',
					room: 'chat',
					path: '/chat#line-did_plc_me~3lbcdefghij2a'
				}
			]
		});
		// Nine minutes on, the proof has under a minute left: a new one.
		vi.advanceTimersByTime(9.5 * 60_000);
		await push.relayWrite(line('@bo.example.com', '3lbcdefghij2c'), empty);
		expect(fake.own).toHaveLength(2);
	});

	it('passes on nothing for a line about nobody, or without the permission', async () => {
		browser();
		const push = await fresh();
		await push.relayWrite(line('just me @me.example.com'), empty);
		fake.account.pushing = 'no';
		await push.relayWrite(line('hi @bo.example.com'), empty);
		expect(fake.own).toEqual([]);
		expect(fake.relayed).toEqual([]);
	});
});
