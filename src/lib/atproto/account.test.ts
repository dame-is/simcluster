import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALLBACK_PATH } from './client-metadata.ts';
import { GROUP, SCOPE } from './config.ts';

// Stand-ins for the OAuth library, the router and the profiles directory.
const fake = vi.hoisted(() => {
	class Over extends Error {}
	class TokenRefreshError extends Error {}
	class TokenInvalidError extends Error {}
	class TokenRevokedError extends Error {}
	return {
		Over,
		TokenRefreshError,
		TokenInvalidError,
		TokenRevokedError,
		/** What the library calls when a session it keeps is gone. */
		deleted: null as null | ((sub: string, cause: unknown) => void),
		restore: vi.fn<(did: string) => Promise<unknown>>(),
		callbackParams: null as URLSearchParams | null,
		initCallback: vi.fn<() => Promise<unknown>>(),
		goto: vi.fn(async (_to: string, _options?: unknown) => {})
	};
});

vi.mock('@atproto/oauth-client-browser', () => ({
	isExpectedSessionError: (e: unknown) => e instanceof fake.Over,
	TokenRefreshError: fake.TokenRefreshError,
	TokenInvalidError: fake.TokenInvalidError,
	buildAtprotoLoopbackClientMetadata: () => ({}),
	BrowserOAuthClient: class {
		constructor(options: { onSessionDeleted: (sub: string, cause: unknown) => void }) {
			fake.deleted = options.onSessionDeleted;
		}
		restore = (did: string) => fake.restore(did);
		readCallbackParams = () => fake.callbackParams;
		initCallback = () => fake.initCallback();
		revoke = async () => {};
	}
}));
vi.mock('$app/navigation', () => ({ goto: fake.goto }));
vi.mock('#lib/directory/profiles.svelte.ts', () => ({
	profiles: new Map(),
	unread: () => true,
	wantProfiles: () => {}
}));

const ME = 'did:plc:me';
const KEY = 'simcluster:account';
const AS_GROUP = 'simcluster:as-group';

class MemoryStorage {
	#items = new Map<string, string>();
	getItem(key: string) {
		return this.#items.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.#items.set(key, String(value));
	}
	removeItem(key: string) {
		this.#items.delete(key);
	}
}

const session = (did: string) => ({
	did,
	sub: did,
	serverMetadata: { issuer: 'https://pds.example' },
	getTokenInfo: async () => ({ scope: SCOPE }),
	signOut: async () => {}
});

/** Someone this browser has kept signed in. */
function keep(did = ME) {
	localStorage.setItem(KEY, JSON.stringify({ did, scope: SCOPE }));
}

/** Their server can't be reached: the kind of failure that passes. */
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

let windowEvents: EventTarget;

async function load(pathname = '/') {
	vi.stubGlobal('location', {
		hostname: '127.0.0.1',
		port: '5173',
		origin: 'http://127.0.0.1:5173',
		href: `http://127.0.0.1:5173${pathname}`,
		pathname,
		search: '',
		hash: ''
	});
	vi.resetModules();
	const { account } = await import('./account.svelte.ts');
	return account;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.stubGlobal('localStorage', new MemoryStorage());
	vi.stubGlobal('sessionStorage', new MemoryStorage());
	windowEvents = new EventTarget();
	vi.stubGlobal('window', windowEvents);
	vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
	fake.restore.mockReset();
	fake.initCallback.mockReset();
	fake.goto.mockClear();
	fake.callbackParams = null;
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('picking up a kept sign-in', () => {
	it('picks up the person by their DID', async () => {
		keep();
		fake.restore.mockImplementation(async (did) => session(did));
		const account = await load();
		await account.start();
		expect(fake.restore).toHaveBeenCalledWith(ME);
		expect(account.status).toBe('in');
		expect(account.did).toBe(ME);
	});

	it('keeps the sign-in when their server cannot be reached, and picks it up a moment later', async () => {
		keep();
		fake.restore.mockImplementationOnce(offline);
		fake.restore.mockImplementation(async (did) => session(did));
		const account = await load();
		await account.start();
		// Still waiting, still kept: not signed out.
		expect(account.status).toBe('starting');
		expect(localStorage.getItem(KEY)).not.toBeNull();
		await vi.advanceTimersByTimeAsync(2e3);
		expect(fake.restore).toHaveBeenCalledTimes(2);
		expect(account.status).toBe('in');
		expect(account.error).toBeNull();
	});

	it('shows them signed out after a few tries, without forgetting them, and picks them up once back online', async () => {
		keep();
		fake.restore.mockImplementation(offline);
		const account = await load();
		await account.start();
		await vi.advanceTimersByTimeAsync(2e3);
		expect(account.status).toBe('starting');
		await vi.advanceTimersByTimeAsync(5e3);
		expect(fake.restore).toHaveBeenCalledTimes(3);
		expect(account.status).toBe('out');
		expect(account.error).toMatch(/still trying/);
		expect(localStorage.getItem(KEY)).not.toBeNull();

		fake.restore.mockImplementation(async (did) => session(did));
		windowEvents.dispatchEvent(new Event('online'));
		await vi.advanceTimersByTimeAsync(0);
		expect(account.status).toBe('in');
		expect(account.error).toBeNull();
		// Picked up once, and no more tries waiting.
		const tries = fake.restore.mock.calls.length;
		await vi.advanceTimersByTimeAsync(600e3);
		expect(fake.restore).toHaveBeenCalledTimes(tries);
	});

	it('lets go of a sign-in that has run out, and says so', async () => {
		keep();
		fake.restore.mockRejectedValue(new fake.Over('The session was revoked'));
		const account = await load();
		await account.start();
		expect(account.status).toBe('out');
		expect(account.error).toMatch(/run out/);
		expect(localStorage.getItem(KEY)).toBeNull();
		await vi.advanceTimersByTimeAsync(600e3);
		expect(fake.restore).toHaveBeenCalledTimes(1);
	});

	it('stops trying once someone has signed out in another tab', async () => {
		keep();
		fake.restore.mockImplementation(offline);
		const account = await load();
		await account.start();
		localStorage.removeItem(KEY);
		await vi.advanceTimersByTimeAsync(2e3);
		expect(fake.restore).toHaveBeenCalledTimes(1);
		expect(account.status).toBe('out');
	});

	it('keeps a sign-in as the group when the group’s host cannot be reached', async () => {
		keep();
		localStorage.setItem(AS_GROUP, JSON.stringify({ by: ME, scope: '' }));
		fake.restore.mockImplementation(async (did) => (did === GROUP.did ? offline() : session(did)));
		const account = await load();
		await account.start();
		expect(account.status).toBe('in');
		expect(account.groupSession).toBeNull();
		expect(localStorage.getItem(AS_GROUP)).not.toBeNull();
	});

	it('lets go of a sign-in as the group that has run out', async () => {
		keep();
		localStorage.setItem(AS_GROUP, JSON.stringify({ by: ME, scope: '' }));
		fake.restore.mockImplementation(async (did) => {
			if (did === GROUP.did) throw new fake.Over('Refresh token expired');
			return session(did);
		});
		const account = await load();
		await account.start();
		expect(account.status).toBe('in');
		expect(localStorage.getItem(AS_GROUP)).toBeNull();
	});
});

describe('a sign-in that ends during a visit', () => {
	async function signedIn() {
		keep();
		fake.restore.mockImplementation(async (did) => session(did));
		const account = await load();
		await account.start();
		return account;
	}

	it('says it has run out when their server will not renew or take it', async () => {
		for (const cause of [new fake.TokenRefreshError(), new fake.TokenInvalidError()]) {
			const account = await signedIn();
			fake.deleted!(ME, cause);
			expect(account.status).toBe('out');
			expect(account.error).toMatch(/run out/);
		}
	});

	it('says nothing when they signed out, here or in another tab', async () => {
		// From another tab the cause arrives as a plain error.
		for (const cause of [new fake.TokenRevokedError(), new Error('Revoked')]) {
			const account = await signedIn();
			fake.deleted!(ME, cause);
			expect(account.status).toBe('out');
			expect(account.error).toBeNull();
		}
	});
});

describe('signing out', () => {
	async function signedIn(signOut: () => Promise<void>) {
		keep();
		fake.restore.mockImplementation(async (did) => ({ ...session(did), signOut }));
		const account = await load();
		await account.start();
		return account;
	}

	it('waits for their server to forget the session', async () => {
		let answer = () => {};
		const account = await signedIn(() => new Promise((resolve) => (answer = resolve)));
		const out = account.signOut();
		await vi.advanceTimersByTimeAsync(1e3);
		expect(account.status).toBe('in');
		expect(account.busy).toBe(true);
		answer();
		await out;
		expect(account.status).toBe('out');
		expect(account.busy).toBe(false);
		expect(localStorage.getItem(KEY)).toBeNull();
	});

	it('goes ahead after a few seconds when their server does not answer', async () => {
		const account = await signedIn(() => new Promise(() => {}));
		const out = account.signOut();
		await vi.advanceTimersByTimeAsync(5e3);
		await out;
		expect(account.status).toBe('out');
		expect(account.busy).toBe(false);
		expect(localStorage.getItem(KEY)).toBeNull();
	});

	it('goes ahead when their server fails', async () => {
		const account = await signedIn(() => Promise.reject(new Error('Bad gateway')));
		await account.signOut();
		expect(account.status).toBe('out');
	});
});

describe('coming back from their server', () => {
	it('signs in whoever came back', async () => {
		fake.callbackParams = new URLSearchParams('state=x&code=y');
		fake.initCallback.mockResolvedValue({ session: session(ME), state: '/feed' });
		fake.restore.mockImplementation(async (did) => session(did));
		const account = await load(CALLBACK_PATH);
		await account.start();
		expect(account.status).toBe('in');
		expect(account.arrived).toBe(true);
		expect(JSON.parse(localStorage.getItem(KEY)!).did).toBe(ME);
		expect(fake.goto).toHaveBeenLastCalledWith('/feed', { replaceState: true });
	});

	it('leaves whoever was signed in still signed in when a trip for more does not finish', async () => {
		keep();
		fake.callbackParams = new URLSearchParams('state=x&error=access_denied');
		fake.initCallback.mockRejectedValue(
			Object.assign(new Error('Access denied'), { state: '/feed' })
		);
		fake.restore.mockImplementation(async (did) => session(did));
		const account = await load(CALLBACK_PATH);
		await account.start();
		expect(fake.goto).toHaveBeenCalledWith('/feed', { replaceState: true });
		expect(fake.restore).toHaveBeenCalledWith(ME);
		expect(account.status).toBe('in');
		expect(localStorage.getItem(KEY)).not.toBeNull();
	});

	it('says a first sign-in did not finish', async () => {
		fake.callbackParams = new URLSearchParams('state=x&error=access_denied');
		fake.initCallback.mockRejectedValue(new Error('Access denied'));
		const account = await load(CALLBACK_PATH);
		await account.start();
		expect(account.status).toBe('out');
		expect(account.error).toMatch(/did not finish/);
		expect(fake.goto).toHaveBeenCalledWith('/', { replaceState: true });
	});

	it('treats the page opened again with nothing to finish like any other page', async () => {
		keep();
		fake.restore.mockImplementation(async (did) => session(did));
		const account = await load(CALLBACK_PATH);
		await account.start();
		expect(fake.initCallback).not.toHaveBeenCalled();
		expect(fake.goto).toHaveBeenCalledWith('/', { replaceState: true });
		expect(account.status).toBe('in');
	});
});
