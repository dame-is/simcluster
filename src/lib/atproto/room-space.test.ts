import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import { RoomSpace } from './room-space.svelte.ts';

/** A space that only says whose it is, and whether it was closed. */
class Space {
	static made: Space[] = [];
	closed = false;
	session: OAuthSession;
	constructor(session: OAuthSession) {
		this.session = session;
		Space.made.push(this);
	}
	close() {
		this.closed = true;
	}
}

const session = (did = 'did:plc:me') => ({ did }) as unknown as OAuthSession;

/** A room whose code arrives only when it is let in, so that something can happen first. */
function slow() {
	const waiting: (() => void)[] = [];
	const room = new RoomSpace(
		() => new Promise<typeof Space>((resolve) => waiting.push(() => resolve(Space)))
	);
	const arrive = async () => {
		for (const letIn of waiting.splice(0)) letIn();
		await vi.advanceTimersByTimeAsync(0);
	};
	return { room, arrive };
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	Space.made = [];
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('a room’s hold on its space', () => {
	it('opens it once for a member, and closes it when they are not one any more', async () => {
		const room = new RoomSpace(async () => Space);
		await room.connect(session(), false);
		expect(room.space).toBeNull();
		await room.connect(session(), true);
		await room.connect(session(), true);
		expect(Space.made).toHaveLength(1);
		expect(room.space).toBe(Space.made[0]);
		await room.connect(session(), false);
		expect(room.space).toBeNull();
		expect(Space.made[0].closed).toBe(true);
	});

	it('opens it when the code loads after failing to, without going into the room again', async () => {
		let tries = 0;
		const room = new RoomSpace(async () => {
			if (++tries === 1) throw new TypeError('Failed to fetch');
			return Space;
		});
		void room.connect(session(), true);
		await vi.advanceTimersByTimeAsync(0);
		expect(room.space).toBeNull();
		void room.connect(session(), true);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(tries).toBe(2);
		expect(room.space).toBe(Space.made[0]);
	});

	it('opens nothing for someone who signed out while the code was on its way', async () => {
		const { room, arrive } = slow();
		void room.connect(session(), true);
		room.keep(null, false);
		await arrive();
		expect(room.space).toBeNull();
		expect(Space.made).toHaveLength(0);
	});

	it('opens one space, on the new session, for someone who signed out and back in meanwhile', async () => {
		const { room, arrive } = slow();
		void room.connect(session(), true);
		room.keep(null, false);
		const back = session();
		void room.connect(back, true);
		await arrive();
		expect(Space.made).toHaveLength(1);
		expect(room.space?.session).toBe(back);
	});

	it('leaves it open while it is the same member’s, and closes it for another', async () => {
		const room = new RoomSpace(async () => Space);
		await room.connect(session(), true);
		room.keep(session(), true);
		expect(room.space).toBe(Space.made[0]);
		room.keep(session('did:plc:other'), true);
		expect(room.space).toBeNull();
		expect(Space.made[0].closed).toBe(true);
	});
});
