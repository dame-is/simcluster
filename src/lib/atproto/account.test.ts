import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALLBACK_PATH } from './client-metadata.ts';
import { GROUP, POST_SCOPES, SCOPE, SCORE_SCOPES } from './config.ts';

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
		/** The sessions in the browser, by DID, and the access tokens their servers have been asked to revoke. */
		stored: new Map<string, unknown>(),
		revoked: [] as string[],
		/** How a server answers when it is told a session is over. */
		revoke: async () => {},
		/** A token being renewed, which the library waits for before it takes a session out itself. */
		renewing: null as null | Promise<void>,
		disposed: 0,
		restore: vi.fn<(did: string) => Promise<unknown>>(),
		callbackParams: null as URLSearchParams | null,
		initCallback: vi.fn<() => Promise<unknown>>(),
		signIn: vi.fn(async (_input: string, _options: { scope: string }) => {}),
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
		signIn = (input: string, options: { scope: string }) => fake.signIn(input, options);
		sessionGetter = {
			getStored: async (did: string) => fake.stored.get(did),
			delStored: async (did: string, cause: unknown) => {
				fake.stored.delete(did);
				fake.deleted?.(did, cause);
			}
		};
		serverFactory = { fromIssuer: async () => server };
		revoke = async (did: string) => {
			await fake.renewing;
			fake.stored.delete(did);
		};
		dispose = async () => void fake.disposed++;
	}
}));
const server = {
	revoke: (token: string) => {
		fake.revoked.push(token);
		return fake.revoke();
	}
};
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
	server,
	getTokenInfo: async () => ({ scope: SCOPE })
});

/** Someone this browser has kept signed in. */
function keep(did = ME) {
	localStorage.setItem(KEY, JSON.stringify({ did, scope: SCOPE }));
	store(did);
}

/** A session the library has in this browser. */
const store = (did: string) =>
	fake.stored.set(did, { tokenSet: { iss: 'https://pds.example', access_token: `token ${did}` } });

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
	fake.stored.clear();
	fake.revoked = [];
	fake.revoke = async () => {};
	fake.renewing = null;
	fake.disposed = 0;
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
		expect(account.status).toBe('in');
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
		expect(account.status).toBe('in');
		await vi.advanceTimersByTimeAsync(5e3);
		expect(fake.restore).toHaveBeenCalledTimes(3);
		expect(account.status).toBe('out');
		expect(account.did).toBeNull();
		expect(account.session).toBeNull();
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

describe('going by the kept sign-in while it is picked up', () => {
	/** A session whose requests to their server can be seen. */
	const asking = (did: string) => ({
		...session(did),
		fetchHandler: vi.fn(async (path: string) => new Response(path))
	});

	/** The page opened by someone kept signed in, whose session is still on its way. */
	async function opened() {
		keep();
		let come = (_: unknown) => {};
		let fail = (_: Error) => {};
		fake.restore.mockImplementation(
			() =>
				new Promise((yes, no) => {
					come = yes;
					fail = no;
				})
		);
		const account = await load();
		const started = account.start();
		await vi.advanceTimersByTimeAsync(0);
		return { account, started, come: (s: unknown) => come(s), fail: (e: Error) => fail(e) };
	}

	it('takes them as signed in at once, and holds what is asked of their server until then', async () => {
		const { account, started, come } = await opened();
		expect(account.status).toBe('in');
		expect(account.did).toBe(ME);
		const before = account.session!;
		expect(before.did).toBe(ME);
		const asked = before.fetchHandler('/xrpc/one', { method: 'POST' });

		const real = asking(ME);
		expect(real.fetchHandler).not.toHaveBeenCalled();
		come(real);
		await started;
		expect(await (await asked).text()).toBe('/xrpc/one');
		expect(real.fetchHandler).toHaveBeenCalledTimes(1);
		// The same session to everything that took it, so nothing starts over.
		expect(account.session).toBe(before);
		expect(account.status).toBe('in');
		expect(account.error).toBeNull();
	});

	it('says where they sign in once the session has come', async () => {
		const { account, started, come } = await opened();
		expect(account.server).toBeNull();
		come(asking(ME));
		await started;
		expect(account.server).toBe('pds.example');
	});

	it('fails what waited when the sign-in has run out, and shows them signed out', async () => {
		const { account, started, fail } = await opened();
		const asked = account.session!.fetchHandler('/xrpc/one');
		asked.catch(() => {});
		fail(new fake.Over('Refresh token expired'));
		await started;
		await expect(asked).rejects.toThrow();
		expect(account.status).toBe('out');
		expect(account.did).toBeNull();
		expect(account.session).toBeNull();
		expect(account.error).toMatch(/run out/);
		expect(localStorage.getItem(KEY)).toBeNull();
	});

	it('leaves letting go of it to the pick-up, when the library says it is gone meanwhile', async () => {
		const { account, started, fail } = await opened();
		// The library says so first, and then fails the pick-up.
		fake.deleted!(ME, new Error('Revoked'));
		expect(account.status).toBe('in');
		fail(new fake.Over('The session was revoked'));
		await started;
		expect(account.status).toBe('out');
		expect(account.error).toMatch(/run out/);
	});

	it('fails what waited once their server has not been reached for a few tries', async () => {
		keep();
		fake.restore.mockImplementation(offline);
		const account = await load();
		await account.start();
		const asked = account.session!.fetchHandler('/xrpc/one');
		asked.catch(() => {});
		await vi.advanceTimersByTimeAsync(7e3);
		await expect(asked).rejects.toThrow(/could not be picked up/);
		expect(account.status).toBe('out');
		expect(account.whose).toBe(ME);
	});

	it('signs them out when they ask before it has come, and ends the session that then does', async () => {
		const { account, started, come } = await opened();
		const asked = account.session!.fetchHandler('/xrpc/one');
		asked.catch(() => {});
		await account.signOut();
		await expect(asked).rejects.toThrow(/Signed out/);
		expect(account.status).toBe('out');
		expect(localStorage.getItem(KEY)).toBeNull();
		// Renewed meanwhile: the library has it in the browser again.
		store(ME);
		come(asking(ME));
		await started;
		expect(account.status).toBe('out');
		expect(account.session).toBeNull();
		expect(fake.stored.size).toBe(0);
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
	async function signedIn(asGroup = false) {
		keep();
		if (asGroup) {
			localStorage.setItem(AS_GROUP, JSON.stringify({ by: ME, scope: '' }));
			store(GROUP.did);
		}
		fake.restore.mockImplementation(async (did) => session(did));
		const account = await load();
		await account.start();
		return account;
	}

	it('takes the session out of the browser, and tells their server', async () => {
		const account = await signedIn();
		await account.signOut();
		expect(account.status).toBe('out');
		expect(account.whose).toBeNull();
		expect(account.busy).toBe(false);
		expect(account.error).toBeNull();
		expect(localStorage.getItem(KEY)).toBeNull();
		expect(fake.stored.size).toBe(0);
		expect(fake.revoked).toEqual([`token ${ME}`]);
	});

	it('does not wait for a server that never answers, theirs or the group’s host', async () => {
		const account = await signedIn(true);
		expect(account.groupSession).not.toBeNull();
		fake.revoke = () => new Promise(() => {});
		await account.signOut();
		expect(account.status).toBe('out');
		expect(account.groupSession).toBeNull();
		expect(fake.stored.size).toBe(0);
		expect(localStorage.getItem(AS_GROUP)).toBeNull();
		expect(fake.revoked.sort()).toEqual([`token ${GROUP.did}`, `token ${ME}`].sort());
	});

	it('goes ahead when their server fails', async () => {
		const account = await signedIn();
		fake.revoke = () => Promise.reject(new Error('Bad gateway'));
		await account.signOut();
		expect(account.status).toBe('out');
		expect(fake.stored.size).toBe(0);
	});

	it('takes out a session for the group that could not be picked up', async () => {
		keep();
		localStorage.setItem(AS_GROUP, JSON.stringify({ by: ME, scope: '' }));
		store(GROUP.did);
		fake.restore.mockImplementation(async (did) => (did === GROUP.did ? offline() : session(did)));
		const account = await load();
		await account.start();
		await account.signOut();
		await vi.advanceTimersByTimeAsync(0);
		expect(fake.stored.size).toBe(0);
		expect(fake.revoked).toContain(`token ${GROUP.did}`);
	});

	it('puts the library’s client away, so nothing still on its way to it is kept', async () => {
		const account = await signedIn();
		await account.signOut();
		expect(fake.disposed).toBe(1);
	});

	it('takes only the group’s session when they stop acting as the group', async () => {
		const account = await signedIn(true);
		fake.revoke = () => new Promise(() => {});
		await account.signOutOfGroup();
		expect(account.status).toBe('in');
		expect(account.groupSession).toBeNull();
		expect([...fake.stored.keys()]).toEqual([ME]);
		expect(fake.revoked).toEqual([`token ${GROUP.did}`]);
		expect(fake.disposed).toBe(0);
	});

	it('takes out one for the group that is put back as its token is renewed', async () => {
		const account = await signedIn(true);
		let renewed = () => {};
		fake.renewing = new Promise((resolve) => (renewed = resolve));
		await account.signOutOfGroup();
		store(GROUP.did);
		renewed();
		await vi.waitFor(() => expect([...fake.stored.keys()]).toEqual([ME]));
	});

	it('does not take up a session for the group that comes after they have gone', async () => {
		keep();
		localStorage.setItem(AS_GROUP, JSON.stringify({ by: ME, scope: '' }));
		let answer = () => {};
		fake.restore.mockImplementation(async (did) => {
			if (did === GROUP.did) await new Promise<void>((resolve) => (answer = resolve));
			return session(did);
		});
		const account = await load();
		const started = account.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(account.status).toBe('in');
		await account.signOut();
		answer();
		await started;
		expect(account.groupSession).toBeNull();
		expect(localStorage.getItem(AS_GROUP)).toBeNull();
	});
});

describe('whose sign-in the browser keeps', () => {
	it('is known before it is picked up, and nobody’s once it has run out', async () => {
		keep();
		let answer = (_: Error) => {};
		fake.restore.mockImplementation(() => new Promise((_, no) => (answer = no)));
		const account = await load();
		expect(account.whose).toBeUndefined();
		const started = account.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(account.whose).toBe(ME);
		answer(new fake.Over('The session was revoked'));
		await started;
		expect(account.whose).toBeNull();
		expect(account.did).toBeNull();
	});

	it('is still theirs while their server cannot be reached', async () => {
		keep();
		fake.restore.mockImplementation(offline);
		const account = await load();
		await account.start();
		await vi.advanceTimersByTimeAsync(60e3);
		expect(account.status).toBe('out');
		expect(account.whose).toBe(ME);
	});

	it('follows a sign-out in another tab while this one is still picking it up', async () => {
		keep();
		let answer = () => {};
		fake.restore.mockImplementation(async (did) => {
			await new Promise<void>((resolve) => (answer = resolve));
			// Renewed: the library has it in the browser again.
			store(did);
			return session(did);
		});
		const account = await load();
		const started = account.start();
		await vi.advanceTimersByTimeAsync(0);
		localStorage.removeItem(KEY);
		fake.stored.clear();
		windowEvents.dispatchEvent(Object.assign(new Event('storage'), { key: KEY }));
		expect(account.status).toBe('out');
		answer();
		await started;
		expect(account.status).toBe('out');
		expect(account.whose).toBeNull();
		expect(account.error).toBeNull();
		expect(localStorage.getItem(KEY)).toBeNull();
		expect(fake.stored.size).toBe(0);
	});
});

describe('going to their server to sign in', () => {
	const asked = () => fake.signIn.mock.lastCall![1].scope.split(' ');

	it('asks for their own scores every time, whatever else is ticked, and with a new account', async () => {
		const account = await load();
		await account.signIn('me.test');
		expect(asked()).toEqual(expect.arrayContaining(SCORE_SCOPES));
		expect(asked()).not.toEqual(expect.arrayContaining(POST_SCOPES));
		await account.signIn('me.test', { post: true });
		expect(asked()).toEqual(expect.arrayContaining([...SCORE_SCOPES, ...POST_SCOPES]));
		await account.create('https://bsky.social');
		expect(asked()).toEqual(expect.arrayContaining(SCORE_SCOPES));
	});

	it('takes signing in again for signing in, and only the Group page’s button for a trip for scores', async () => {
		keep();
		fake.restore.mockImplementation(async (did) => session(did));
		const account = await load();
		await account.start();
		await vi.waitFor(() => expect(account.readingScores).toBe('yes'));
		await account.signInAgain();
		expect(asked()).toEqual(expect.arrayContaining(SCORE_SCOPES));
		expect(sessionStorage.getItem('simcluster:asking-scores')).toBeNull();
		await account.allowReadingScores();
		expect(sessionStorage.getItem('simcluster:asking-scores')).toBe('1');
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

	it('says where they stand after signing in, and not after a trip for their scores alone', async () => {
		fake.callbackParams = new URLSearchParams('state=x&code=y');
		fake.initCallback.mockResolvedValue({ session: session(ME), state: '/group' });
		const signedIn = await load(CALLBACK_PATH);
		await signedIn.start();
		expect(signedIn.arrived).toBe(true);

		// Signed in already now, and back from allowing it on the Group page.
		sessionStorage.setItem('simcluster:asking-scores', '1');
		const back = await load(CALLBACK_PATH);
		await back.start();
		expect(back.status).toBe('in');
		expect(back.arrived).toBe(false);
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
