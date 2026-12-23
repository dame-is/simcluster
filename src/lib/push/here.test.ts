import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Kind } from './config.ts';

/** Saying that a member is on the site, against a pretend page, account and device. */

const fake = vi.hoisted(() => ({
	push: { mine: true, kinds: [] as string[], sayHere: () => {} },
	settings: {
		sync: 'synced',
		roomMessages: false,
		roomPushes: false,
		set: (_: { roomPushes?: true | null }) => {}
	}
}));
vi.mock('./push.svelte.ts', () => ({ push: fake.push }));
vi.mock('#lib/settings/settings.svelte.ts', () => ({ settings: fake.settings }));

const { BEAT_MS, Here, LEAST_MS } = await import('./here.svelte.ts');

describe('saying someone is here', () => {
	let look = () => {};
	const page = {
		visibilityState: 'visible',
		addEventListener: (_: string, fn: () => void) => void (look = fn),
		removeEventListener: () => void (look = () => {})
	};
	const say = vi.spyOn(fake.push, 'sayHere');
	const set = vi.spyOn(fake.settings, 'set');
	const chose = (...kinds: Kind[]) => (fake.push.kinds = kinds);

	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('document', page);
		page.visibilityState = 'visible';
		Object.assign(fake.settings, { sync: 'synced', roomMessages: false, roomPushes: false });
		chose('rooms', 'announcements');
		say.mockClear();
		set.mockClear();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('says nothing for anyone who hasn’t asked for everything in a room', () => {
		const here = new Here();
		here.follow(true);
		vi.advanceTimersByTime(BEAT_MS * 2);
		fake.settings.roomMessages = true;
		here.follow(false);
		expect(say).not.toHaveBeenCalled();
	});

	it('says so as they come, now and then while they are in view, and as they go', () => {
		fake.settings.roomMessages = true;
		const here = new Here();
		here.follow(true);
		here.follow(true);
		expect(say).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(BEAT_MS);
		expect(say).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(LEAST_MS);
		page.visibilityState = 'hidden';
		look();
		expect(say).toHaveBeenCalledTimes(3);
		vi.advanceTimersByTime(BEAT_MS * 2);
		expect(say).toHaveBeenCalledTimes(3);
		page.visibilityState = 'visible';
		look();
		// Straight back out again: no need.
		look();
		expect(say).toHaveBeenCalledTimes(4);
		fake.settings.roomMessages = false;
		here.follow(true);
		vi.advanceTimersByTime(BEAT_MS * 2);
		look();
		expect(say).toHaveBeenCalledTimes(4);
	});

	it('says in their account that a device of theirs has it, once the account has been read', () => {
		chose('room:chat');
		fake.settings.sync = 'reading';
		const here = new Here();
		here.follow(true);
		expect(say).toHaveBeenCalledTimes(1);
		expect(set).not.toHaveBeenCalled();
		fake.settings.sync = 'synced';
		here.follow(true);
		expect(set).toHaveBeenCalledWith({ roomPushes: true });
		fake.settings.roomPushes = true;
		here.follow(true);
		expect(set).toHaveBeenCalledTimes(1);
	});
});
