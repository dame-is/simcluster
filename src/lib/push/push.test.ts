import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	anyWaits,
	defaultKinds,
	digestOf,
	gathered,
	REGISTER_METHOD,
	RELAY_METHOD,
	spread,
	wanted,
	withDigest,
	type Kind
} from './config.ts';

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
			{ did: 'did:plc:me', handle: 'me.example.com', roles: ['member'] },
			{ did: 'did:plc:bo', handle: 'bo.example.com', roles: ['member', 'admin'] }
		] as { did: string; handle: string; roles: string[] }[] | null,
		/** What the group's host lets this member do for it. */
		actions: [] as string[],
		own: [] as { method: string; query: Record<string, unknown> }[],
		settings: { roomPushes: false, set: (_: { roomPushes?: true | null }) => {} },
		registered: [] as { kinds: Kind[]; proof?: string; untie?: boolean }[],
		relayed: [] as { proof: string; items: unknown[] }[],
		/** What the next relays fail with, in order. */
		relayFails: [] as unknown[],
		/** Whether the database can't be reached. */
		down: false,
		/** Set to run while their server is signing a proof, or while the database is taking one in. */
		signing: null as null | (() => Promise<void>),
		takingIn: null as null | (() => Promise<void>),
		/** What the database has for the device. */
		standing: null as null | { kinds: Kind[]; did: string | null; checking: boolean; refused: null }
	};
	return state;
});

vi.mock('#lib/atproto/account.svelte.ts', () => ({ account: fake.account }));
vi.mock('#lib/settings/settings.svelte.ts', () => ({ settings: fake.settings }));
vi.mock('#lib/atproto/access.svelte.ts', () => ({
	access: () => ({ kind: fake.member ? 'member' : 'nonmember' })
}));
vi.mock('#lib/atproto/group.svelte.ts', () => ({
	group: {
		get members() {
			return fake.members;
		},
		get standing() {
			return { member: true, roles: ['member'], actions: fake.actions, labelSpaces: [] };
		},
		loadMembers: async () => {
			fake.members = [{ did: 'did:plc:bo', handle: 'bo.example.com', roles: ['admin'] }];
		}
	}
}));
vi.mock('#lib/atproto/xrpc.ts', () => ({
	XrpcError: class extends Error {
		status = 403;
		error = 'ScopeMissingError';
	},
	missingScope: (error: string) => error === 'ScopeMissingError',
	own: async (_session: unknown, method: string, { query }: { query: Record<string, unknown> }) => {
		fake.own.push({ method, query });
		await fake.signing?.();
		return { token: `token.for.${String(query.lxm)}` };
	}
}));
vi.mock('./registry.ts', () => ({
	PushServerError: class extends Error {
		constructor(
			message: string,
			readonly status: number
		) {
			super(message);
		}
	},
	register: async (
		_sub: unknown,
		kinds: Kind[],
		options: { proof?: string; untie?: boolean } = {}
	) => {
		if (fake.down) throw new Error('Not reached');
		fake.registered.push({ kinds: [...kinds], ...options });
		if (options.proof) await fake.takingIn?.();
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
		if (fake.down) throw new Error('Not reached');
		if (fake.standing?.checking)
			fake.standing = { ...fake.standing, did: 'did:plc:me', checking: false };
		return fake.standing;
	},
	unregister: async () => {
		fake.standing = null;
	},
	relay: async (proof: string, items: unknown[]) => {
		if (fake.relayFails.length) throw fake.relayFails.shift();
		fake.relayed.push({ proof, items });
	}
}));

/** Storage over a map, so a test can look in it, and a page opened again finds what is there. */
const storage = (kept: Map<string, string>) => ({
	getItem: (k: string) => kept.get(k) ?? null,
	setItem: (k: string, v: string) => void kept.set(k, v),
	removeItem: (k: string) => void kept.delete(k)
});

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
	const local = new Map<string, string>();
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
	vi.stubGlobal('sessionStorage', storage(kept));
	vi.stubGlobal('localStorage', storage(local));
	return { kept, local, reg, subscribe: () => (sub = made()) };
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
	fake.relayFails = [];
	fake.account.cannotPush = () => {};
	fake.down = false;
	fake.signing = null;
	fake.takingIn = null;
	fake.standing = null;
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('what can be asked for', () => {
	it('keeps the three about you as one, which is what was kept before each could be chosen', () => {
		expect(spread(['rooms', 'announcements'])).toEqual([
			'mentions',
			'replies',
			'comments',
			'announcements'
		]);
		expect(gathered(['comments', 'announcements', 'replies', 'mentions'])).toEqual([
			'rooms',
			'announcements'
		]);
		expect(gathered(['room:chat', 'rooms', 'comments'])).toEqual(['rooms', 'room:chat']);
		expect(gathered(['comments', 'mentions'])).toEqual(['mentions', 'comments']);
	});

	it('has one digest at most', () => {
		expect(digestOf(['mentions', 'digest:weekly'])).toBe('digest:weekly');
		expect(digestOf(['mentions'])).toBeNull();
		expect(withDigest(['digest:weekly', 'rooms'], 'digest:daily')).toEqual([
			'rooms',
			'digest:daily'
		]);
		expect(withDigest(['digest:weekly', 'mentions'], null)).toEqual(['mentions']);
		expect(anyWaits(['mentions', 'digest:daily'])).toBe(true);
		expect(anyWaits(['room:chat'])).toBe(true);
		expect(anyWaits(['rooms', 'announcements', 'bluesky'])).toBe(false);
	});

	it('begins with mentions, announcements and a weekly digest for a member', () => {
		expect(defaultKinds(true)).toEqual(['mentions', 'announcements', 'digest:weekly']);
		expect(defaultKinds(true, true)).toEqual([
			'mentions',
			'reports',
			'announcements',
			'digest:weekly'
		]);
		expect(defaultKinds(false, true)).toEqual(['announcements']);
		expect(defaultKinds(false)).toEqual(['announcements']);
	});

	it('goes by each', () => {
		expect(wanted(['mentions'], 'call')).toBe(true);
		expect(wanted(['mentions'], 'reply')).toBe(false);
		expect(wanted(['replies'], 'answer-reply')).toBe(true);
		expect(wanted(['room:chat', 'announcements'], 'mention')).toBe(false);
	});
});

describe('turning notifications on', () => {
	it('gives a member mentions, announcements and a weekly digest, and ties the device to them', async () => {
		browser();
		const push = await fresh();
		await push.start();
		expect(push.state).toBe('off');
		const on = push.turnOn();
		await vi.advanceTimersByTimeAsync(5000);
		await on;
		expect(fake.registered.map((r) => r.kinds)).toEqual([
			['announcements'],
			['mentions', 'announcements', 'digest:weekly']
		]);
		expect(fake.registered[1].proof).toBe(`token.for.${REGISTER_METHOD}`);
		expect(fake.own.map((o) => o.query.lxm)).toEqual([REGISTER_METHOD]);
		expect(push.state).toBe('on');
		expect(push.mine).toBe(true);
		expect(push.kinds).toEqual(['mentions', 'announcements', 'digest:weekly']);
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
		const back = await fresh();
		const started = back.start();
		await vi.advanceTimersByTimeAsync(5000);
		await started;
		expect(fake.registered.at(-1)).toEqual({
			kinds: ['mentions', 'announcements', 'digest:weekly'],
			proof: `token.for.${REGISTER_METHOD}`
		});
		expect(back.mine).toBe(true);
		expect(b.kept.size).toBe(0);
	});

	/** Turn them on as someone whose sign-in doesn't allow proofs yet: they are away at their server. */
	async function away() {
		fake.account.pushing = 'no';
		const b = browser();
		const push = await fresh();
		await push.start();
		await push.turnOn();
		expect(b.kept.size).toBe(1);
		vi.resetModules();
		return b;
	}

	it('finishes once the sign-in is picked up, when that comes after the device is looked at', async () => {
		const b = await away();
		fake.account.pushing = 'yes';
		fake.account.session = null;
		const back = await fresh();
		await back.start();
		expect(back.state).toBe('on');
		expect(back.kinds).toEqual(['announcements']);
		expect(b.kept.size).toBe(1);

		fake.account.session = { did: 'did:plc:me' };
		const tied = back.finishTying();
		await vi.advanceTimersByTimeAsync(5000);
		await tied;
		expect(back.mine).toBe(true);
		expect(back.kinds).toEqual(['mentions', 'announcements', 'digest:weekly']);
		expect(b.kept.size).toBe(0);
	});

	it('does not send them back to their server when they said no there', async () => {
		const b = await away();
		const back = await fresh();
		await back.start();
		expect(fake.account.allowPushing).toHaveBeenCalledOnce();
		expect(back.kinds).toEqual(['announcements']);
		expect(b.kept.size).toBe(0);
	});

	it('leaves what one person chose out of it when someone else signs in', async () => {
		const b = await away();
		fake.account.pushing = 'yes';
		fake.account.session = { did: 'did:plc:bo' };
		const back = await fresh();
		await back.start();
		expect(fake.own).toEqual([]);
		expect(back.kinds).toEqual(['announcements']);
		expect(b.kept.size).toBe(0);
	});

	it('says in their account that everything in a room is no longer wanted here', async () => {
		browser();
		const push = await fresh();
		await push.start();
		const on = push.turnOn();
		await vi.advanceTimersByTimeAsync(5000);
		await on;
		const set = vi.spyOn(fake.settings, 'set');
		await push.choose(['mentions', 'room:chat']);
		await push.choose(['mentions', 'announcements']);
		expect(push.kinds).toEqual(['mentions', 'announcements']);
		await push.choose(['announcements']);
		expect(set.mock.calls).toEqual([[{ roomPushes: null }]]);
		await push.choose(['room:chat']);
		await push.turnOff();
		expect(set).toHaveBeenCalledTimes(2);
	});

	it('shows them as off when the browser will not say, so they can be turned on', async () => {
		const b = browser('granted');
		b.reg.pushManager.getSubscription = async () => {
			throw new Error('No push service');
		};
		const push = await fresh();
		await push.start();
		expect(push.state).toBe('off');
	});

	it('shows blocked when the browser says no', async () => {
		browser('denied');
		const push = await fresh();
		await push.start();
		expect(push.state).toBe('blocked');
	});
});

describe('signing out', () => {
	/** A device the person has already tied to them, on a page just opened. */
	async function tied() {
		const b = browser('granted');
		b.subscribe();
		fake.standing = {
			kinds: ['rooms', 'announcements'],
			did: 'did:plc:me',
			checking: false,
			refused: null
		};
		return { b, push: await fresh() };
	}
	const letGo = { kinds: ['announcements'], untie: true };

	it('lets the device go, keeping announcements', async () => {
		const { b, push } = await tied();
		await push.start();
		await push.signedOut('did:plc:me');
		expect(fake.registered).toEqual([letGo]);
		expect(push.kinds).toEqual(['announcements']);
		expect(b.local.size).toBe(0);
	});

	it('lets it go when they sign out before the device has been looked at', async () => {
		const { b, push } = await tied();
		const started = push.start();
		await push.signedOut('did:plc:me');
		await started;
		expect(fake.registered).toEqual([letGo]);
		expect(fake.standing!.did).toBeNull();
		expect(b.local.size).toBe(0);
	});

	it('lets it go on the next visit when the database cannot be reached', async () => {
		const { b, push } = await tied();
		await push.start();
		fake.down = true;
		await push.signedOut('did:plc:me');
		expect(fake.standing!.did).toBe('did:plc:me');

		// A visit with the database still out of reach, and one after it is back.
		vi.resetModules();
		await (await fresh()).start();
		expect(b.local.size).toBe(1);
		fake.down = false;
		vi.resetModules();
		await (await fresh()).start();
		expect(fake.registered).toEqual([letGo]);
		expect(b.local.size).toBe(0);
	});

	it('lets go of a device whose proof is still being checked', async () => {
		const { push } = await tied();
		fake.standing!.did = null;
		await push.start();
		push.standing = { ...push.standing!, checking: true };
		await push.signedOut('did:plc:me');
		expect(fake.registered).toEqual([letGo]);
	});

	it('does not tie the device when they sign out before their server has signed the proof', async () => {
		const b = browser();
		const push = await fresh();
		await push.start();
		fake.signing = async () => {
			fake.account.session = null;
			await push.signedOut('did:plc:me');
		};
		await push.turnOn();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fake.registered).toEqual([{ kinds: ['announcements'] }]);
		expect(push.error).toBeNull();
		expect(push.busy).toBe(false);
		expect(b.local.size).toBe(0);
	});

	it('lets it go again when they sign out while the proof is on its way in', async () => {
		const b = browser();
		const push = await fresh();
		await push.start();
		fake.takingIn = async () => {
			fake.account.session = null;
			await push.signedOut('did:plc:me');
		};
		await push.turnOn();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fake.registered.at(-1)).toEqual(letGo);
		expect(fake.standing).toMatchObject({ did: null, checking: false });
		expect(push.kinds).toEqual(['announcements']);
		expect(b.local.size).toBe(0);
	});

	it.each<[string, () => Promise<void>]>([
		['its answer is lost', () => Promise.reject(new TypeError('Failed to fetch'))],
		['the tab is closed', () => new Promise(() => {})]
	])(
		'goes on the next visit when they sign out with the proof on its way in and %s',
		async (_, end) => {
			browser();
			const push = await fresh();
			await push.start();
			fake.takingIn = async () => {
				fake.account.session = null;
				await push.signedOut('did:plc:me');
				fake.standing = { kinds: ['rooms'], did: null, checking: true, refused: null };
				await end();
			};
			void push.turnOn();
			await vi.advanceTimersByTimeAsync(60_000);
			// The consumer takes the proof all the same.
			fake.standing = { ...fake.standing!, did: 'did:plc:me', checking: false };
			vi.resetModules();
			await (await fresh()).start();
			expect(fake.standing).toMatchObject({ did: null });
		}
	);

	it('is let go when someone else signs in, not when a sign-in has run out', async () => {
		const { push } = await tied();
		await push.start();
		await push.finishTying();
		expect(fake.standing).toMatchObject({ did: 'did:plc:me' });
		fake.account.session = { did: 'did:plc:bo' } as typeof fake.account.session;
		await push.finishTying();
		expect(fake.standing).toMatchObject({ did: null });
	});

	it('leaves alone a device tied to someone else, and one with no subscription', async () => {
		const { b, push } = await tied();
		await push.start();
		await push.signedOut('did:plc:bo');
		expect(fake.standing!.did).toBe('did:plc:me');
		expect(b.local.size).toBe(0);

		const without = browser('granted');
		vi.resetModules();
		const other = await fresh();
		await other.start();
		await other.signedOut('did:plc:me');
		expect(fake.registered).toEqual([]);
		expect(without.local.size).toBe(0);
	});

	it('keeps it for someone who has signed in again and tied it again since', async () => {
		const { b, push } = await tied();
		await push.start();
		fake.down = true;
		await push.signedOut('did:plc:me');
		fake.down = false;
		const again = push.tie(['rooms', 'announcements']);
		await vi.advanceTimersByTimeAsync(5000);
		await again;
		expect(b.local.size).toBe(0);
		vi.resetModules();
		await (await fresh()).start();
		expect(fake.standing!.did).toBe('did:plc:me');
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
				},
				{ why: 'news', room: 'chat' }
			]
		});
		// Nine minutes on, the proof has under a minute left: a new one.
		vi.advanceTimersByTime(9.5 * 60_000);
		await push.relayWrite(line('@bo.example.com', '3lbcdefghij2c'), empty);
		expect(fake.own).toHaveLength(2);
	});

	it('says only which room something is new in, when it is about nobody', async () => {
		browser();
		const push = await fresh();
		await push.relayWrite(line('just me @me.example.com'), empty);
		await push.relayWrite({ kind: 'other', id: 'did:plc:me/x', room: 'arcade' }, empty);
		await push.relayNews('photos');
		await push.sayHere();
		expect(fake.relayed.map((r) => r.items)).toEqual([
			[{ why: 'news', room: 'chat' }],
			[{ why: 'news', room: 'arcade' }],
			[{ why: 'news', room: 'photos' }],
			[{ why: 'here' }]
		]);
	});

	it('passes on nothing without the permission, and offers it only when it was about someone', async () => {
		browser();
		const push = await fresh();
		fake.account.pushing = 'no';
		await push.relayWrite(line('just me'), empty);
		expect(push.untold).toEqual([]);
		await push.relayWrite(line('hi @bo.example.com'), empty);
		expect(push.untold.map((item) => item.why)).toEqual(['mention']);
		await push.relayNews('photos');
		expect(push.untold).toHaveLength(1);
		expect(fake.own).toEqual([]);
		expect(fake.relayed).toEqual([]);
	});

	it('tries while the sign-in’s permissions are still being read', async () => {
		browser();
		const push = await fresh();
		fake.account.pushing = 'unknown';
		await push.relayWrite(line('hi @bo.example.com'), empty);
		expect(fake.relayed).toHaveLength(1);
	});

	it('tries again when the database is in trouble, and not when it refuses the relay', async () => {
		browser();
		const { PushServerError } = await import('./registry.ts');
		const push = await fresh();
		fake.relayFails = [new PushServerError('Too much is waiting', 503), new TypeError('offline')];
		const sending = push.relayWrite(line('hi @bo.example.com'), empty);
		await vi.advanceTimersByTimeAsync(20_000);
		await sending;
		expect(fake.relayed).toHaveLength(1);
		fake.relayFails = [new PushServerError('Not one the site sends', 400)];
		await push.relayWrite(line('hi @bo.example.com', '3lbcdefghij2b'), empty);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fake.relayed).toHaveLength(1);
	});

	it('gives up after three tries', async () => {
		browser();
		const push = await fresh();
		fake.relayFails = Array.from({ length: 3 }, () => new TypeError('offline'));
		const sending = push.relayWrite(line('hi @bo.example.com'), empty);
		await vi.advanceTimersByTimeAsync(60_000);
		await sending;
		expect(fake.relayFails).toEqual([]);
		expect(fake.relayed).toEqual([]);
	});

	it('keeps who wasn’t told, and tells them once the permission is there', async () => {
		browser();
		const push = await fresh();
		fake.account.pushing = 'no';
		await push.relayWrite(line('hi @bo.example.com'), empty);
		expect(push.untold.map(({ to }) => to)).toEqual(['did:plc:bo']);
		// Away at their server and back: a new page, with the permission.
		vi.resetModules();
		vi.advanceTimersByTime(30_000);
		fake.account.pushing = 'yes';
		const back = await fresh();
		await back.finishTying();
		await vi.advanceTimersByTimeAsync(0);
		expect(fake.relayed).toHaveLength(1);
		expect(back.untold).toEqual([]);
		// Only the once.
		await back.finishTying();
		await vi.advanceTimersByTimeAsync(0);
		expect(fake.relayed).toHaveLength(1);
	});

	it('lets who wasn’t told go once it is old news, or someone else is signed in', async () => {
		browser();
		const push = await fresh();
		fake.account.pushing = 'no';
		await push.relayWrite(line('hi @bo.example.com'), empty);
		vi.advanceTimersByTime(11 * 60_000);
		fake.account.pushing = 'yes';
		await push.finishTying();
		await vi.advanceTimersByTimeAsync(0);
		expect(fake.relayed).toEqual([]);

		fake.account.pushing = 'no';
		await push.relayWrite(line('hi @bo.example.com'), empty);
		await push.signedOut('did:plc:me');
		expect(push.untold).toEqual([]);
	});

	it('passes on a report as one, reading who the moderators are first where it has to', async () => {
		browser();
		const push = await fresh();
		const before = fake.members;
		fake.members = null;
		await push.relayReport({ subject: 'did:plc:mal', href: null });
		fake.members = before;
		expect(fake.relayed).toEqual([
			{
				proof: `token.for.${RELAY_METHOD}`,
				items: [
					{
						ref: expect.stringMatching(/^did:plc:me\/[2-7a-z]{13}$/),
						to: 'did:plc:bo',
						why: 'report',
						room: 'backroom',
						path: '/backroom'
					}
				]
			}
		]);
		// The only moderator is who it is about: there is nobody to tell.
		await push.relayReport({ subject: 'did:plc:bo', href: null });
		expect(fake.relayed).toHaveLength(1);
	});

	it('keeps a report apart from what they wrote, and passes both on once it may', async () => {
		browser();
		const push = await fresh();
		fake.account.pushing = 'no';
		push.dontAsk();
		await push.relayReport({ subject: 'did:plc:mal', href: '/chat' });
		expect(push.untoldReport).toBe(true);
		expect(push.untold).toEqual([]);
		vi.resetModules();
		vi.advanceTimersByTime(30_000);
		fake.account.pushing = 'yes';
		const back = await fresh();
		await back.finishTying();
		await vi.advanceTimersByTimeAsync(0);
		expect(fake.relayed.map((r) => r.items)).toEqual([
			[expect.objectContaining({ to: 'did:plc:bo', why: 'report', room: 'chat' })]
		]);
		expect(back.untoldReport).toBe(false);
		await back.finishTying();
		await vi.advanceTimersByTimeAsync(0);
		expect(fake.relayed).toHaveLength(1);

		fake.account.pushing = 'no';
		await back.relayReport({ subject: 'did:plc:mal', href: null });
		await back.signedOut('did:plc:me');
		expect(back.untoldReport).toBe(false);
	});

	it('offers to allow it when their server refuses the proof, unless they said not to ask', async () => {
		browser();
		const { XrpcError } = await import('#lib/atproto/xrpc.ts');
		const push = await fresh();
		fake.account.cannotPush = vi.fn();
		const refused = () => {
			throw new (XrpcError as unknown as new () => Error)();
		};
		fake.signing = async () => refused();
		await push.relayWrite(line('hi @bo.example.com'), empty);
		expect(fake.account.cannotPush).toHaveBeenCalledOnce();
		expect(push.untold).toHaveLength(1);
		push.dontAsk();
		expect(push.untold).toEqual([]);
		await push.relayWrite(line('hi @bo.example.com', '3lbcdefghij2b'), empty);
		expect(push.untold).toEqual([]);
	});
});
