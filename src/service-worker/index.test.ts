import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { declared } from '../../consumer/lib/push/messages.ts';

/*
 * The service worker against a pretend browser: what it answers a page's
 * requests with when what it keeps can and can't be used, and where a
 * pressed notification goes.
 */

const HOST = 'https://simcluster.net';

const worker = vi.hoisted(() => ({
	listeners: {} as Record<string, (event: unknown) => void>,
	clients: { matchAll: async () => [] as unknown[], openWindow: async (_path: string) => null },
	registration: {
		showNotification: async (_title: string, _options: { data: unknown; renotify?: boolean }) => {},
		getNotifications: async (_filter: { tag: string }) => [] as { data: unknown }[]
	}
}));

vi.mock('$app/env', () => ({ version: '1' }));
vi.mock('$app/service-worker', () => ({
	self: {
		addEventListener: (type: string, heard: (event: unknown) => void) => {
			worker.listeners[type] = heard;
		},
		location: { origin: 'https://simcluster.net' },
		clients: worker.clients,
		registration: worker.registration
	}
}));

await import('./index.ts');

/** Gives the worker an event, and waits for what it asked to be kept awake for. */
async function tell(type: string, event: Record<string, unknown>) {
	const waits: Promise<unknown>[] = [];
	worker.listeners[type]({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) });
	await Promise.all(waits);
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('answering a request', () => {
	const SCRIPT = '/_app/immutable/chunks/a.js';

	/** What is kept, by path. */
	let kept: Record<string, string>;
	const cache = {
		match: vi.fn(),
		put: vi.fn()
	};

	/** What the network sends, or an error for no network. */
	const network = (answer: string | Error) =>
		vi.stubGlobal('fetch', async () => {
			if (answer instanceof Error) throw answer;
			const response = new Response(answer);
			Object.defineProperty(response, 'type', { value: 'basic' });
			return response;
		});

	/** What the worker answers with. */
	async function ask(path: string, mode = 'cors'): Promise<string> {
		let answer: Promise<Response> | undefined;
		worker.listeners.fetch({
			request: { method: 'GET', url: HOST + path, mode },
			respondWith: (given: Promise<Response>) => (answer = given),
			waitUntil: () => {}
		});
		return (await answer!).text();
	}

	beforeEach(() => {
		kept = {};
		cache.match.mockImplementation(async (asked: string | { url: string }) => {
			const path = typeof asked === 'string' ? asked : new URL(asked.url).pathname;
			return path in kept ? new Response(kept[path]) : undefined;
		});
		cache.put.mockImplementation(async (asked: { url: string }, response: Response) => {
			kept[new URL(asked.url).pathname] = await response.text();
		});
		vi.stubGlobal('caches', { open: async () => cache });
	});

	it('gives built code from what is kept, and keeps what is new', async () => {
		network('from the network');
		expect(await ask(SCRIPT)).toBe('from the network');
		await vi.waitFor(() => expect(kept[SCRIPT]).toBe('from the network'));

		network(new Error('offline'));
		expect(await ask(SCRIPT)).toBe('from the network');
	});

	it('gives a page from the network, and the one kept, or Home, without it', async () => {
		kept = { '/': 'Home', '/about': 'as it was' };
		network('new');
		expect(await ask('/about', 'navigate')).toBe('new');
		await vi.waitFor(() => expect(kept['/about']).toBe('new'));

		network(new Error('offline'));
		expect(await ask('/about?part=2', 'navigate')).toBe('new');
		expect(await ask('/map', 'navigate')).toBe('Home');
	});

	it('asks for a page past the browser’s own cache, which going back would be content with', async () => {
		const asked = vi.fn(async (_request: unknown, _init?: RequestInit) => new Response('new'));
		vi.stubGlobal('fetch', asked);
		expect(await ask('/about', 'navigate')).toBe('new');
		expect(asked.mock.lastCall![1]).toEqual({ cache: 'no-cache' });
	});

	it.each([
		['can’t be opened', () => vi.stubGlobal('caches', { open: () => Promise.reject(new Error()) })],
		['can’t be read', () => cache.match.mockRejectedValue(new Error())],
		['can’t be added to', () => cache.put.mockRejectedValue(new Error())],
		['is slow to add to', () => cache.put.mockReturnValue(new Promise(() => {}))]
	])('gives what the network sends when what is kept %s', async (_, broken) => {
		kept = { '/about': 'as it was' };
		broken();
		network('new');

		expect(await ask(SCRIPT)).toBe('new');
		expect(await ask('/about', 'navigate')).toBe('new');
	});
});

describe('a notification', () => {
	/** Where pressing a notification for this address goes, in a new window. */
	async function pressed(url: unknown) {
		const shown = vi.spyOn(worker.registration, 'showNotification');
		const opened = vi.spyOn(worker.clients, 'openWindow');
		await tell('push', { data: { json: () => ({ title: 'New', url }) } });
		const data = shown.mock.lastCall![1].data;
		await tell('notificationclick', { notification: { data, close: () => {} } });
		return opened.mock.lastCall![0];
	}

	it('is heard when it takes the place of another, and not when it is the same one again', async () => {
		const shown = vi.spyOn(worker.registration, 'showNotification');
		const push = (url: string, tag?: string) =>
			tell('push', { data: { json: () => ({ title: 'New', url, tag }) } });

		await push('/chat#line-a', 'rooms:chat');
		expect(shown.mock.lastCall![1].renotify).toBe(true);
		vi.spyOn(worker.registration, 'getNotifications').mockResolvedValue([
			{ data: { url: '/chat#line-a' } }
		]);
		await push('/chat#line-b', 'rooms:chat');
		expect(shown.mock.lastCall![1].renotify).toBe(true);
		await push('/chat#line-a', 'rooms:chat');
		expect(shown.mock.lastCall![1].renotify).toBe(false);
		// Browsers refuse to be told to without a tag.
		await push('/chat#line-c');
		expect(shown.mock.lastCall![1].renotify).toBe(false);
	});

	it('is told of to the tabs that are open', async () => {
		const postMessage = vi.fn();
		vi.spyOn(worker.clients, 'matchAll').mockResolvedValue([{ postMessage }]);
		await tell('push', {
			data: { json: () => ({ title: 'New', url: '/chat#line-a', tag: 'rooms:chat' }) }
		});
		expect(postMessage).toHaveBeenCalledWith({
			type: 'simcluster:pushed',
			path: '/chat#line-a',
			tag: 'rooms:chat'
		});
	});

	it('reads the form Apple’s devices are sent, where the system leaves it to the worker', async () => {
		const shown = vi.spyOn(worker.registration, 'showNotification');
		const push = (message: object) => tell('push', { data: { json: () => message } });

		const message = { title: '@ada mentioned you', url: '/chat#line-a', tag: 'rooms:chat' };
		await push(declared(message));
		expect(shown.mock.lastCall![0]).toBe('@ada mentioned you');
		expect(shown.mock.lastCall![1]).toMatchObject({
			tag: 'rooms:chat',
			data: { url: '/chat#line-a' }
		});

		await push({ web_push: 8030, notification: { title: 'Hi', navigate: 'https://example.com/' } });
		expect(shown.mock.lastCall![1].data).toEqual({ url: '/notifications' });
		await push({ web_push: 8030 });
		expect(shown.mock.lastCall![0]).toBe('simcluster.net');
	});

	it('opens the page of the site it names', async () => {
		for (const path of [
			'/',
			'/chat?channel=forum#line-a~b',
			'/feed?post=did:plc:ada/3lbc',
			'/a?b=//c'
		])
			expect(await pressed(path)).toBe(path);
	});

	it('opens Notifications for anything that is not a path on the site', async () => {
		for (const url of [
			undefined,
			5,
			'https://example.com/',
			'//example.com/',
			'/\\example.com/',
			'/chat//example'
		])
			expect(await pressed(url), String(url)).toBe('/notifications');
	});
});
