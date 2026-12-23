import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP, HOST_METHODS } from './config.ts';
import { STANDING_KEPT_AS } from './standing.ts';
import { XrpcError } from './xrpc.ts';

/**
 * A member's place in the group on a visit after their first: what the
 * browser kept of it stands while the host is asked again, and the host has
 * the last word. The host and the browser's storage are stand-ins.
 */

const ME = 'did:plc:me';
const me = vi.hoisted(() => ({
	session: null as null | { did: string },
	did: null as string | null
}));
vi.mock('./account.svelte.ts', () => ({ account: me }));

const saved = vi.hoisted(() => ({
	things: new Map<string, unknown>(),
	emptied: [] as string[]
}));
vi.mock('./saved.ts', () => ({
	emptySaved: (did: string) => {
		saved.emptied.push(did);
		saved.things.clear();
	},
	readThing: async (did: string, name: string) => saved.things.get(`${did} ${name}`) ?? null,
	writeThing: async (did: string, name: string, value: unknown) =>
		void saved.things.set(`${did} ${name}`, value)
}));

type Viewer = { member: boolean; accepted: boolean; roles: { role: string }[] };
const host = vi.hoisted(() => ({
	/** What it says of the person, or what it fails with. */
	viewer: null as Viewer | null,
	fails: null as Error | null,
	/** Set to hold its answer until the test lets it go. */
	hold: false,
	release: () => {},
	asked: [] as string[]
}));
vi.mock('./host.ts', () => ({
	forgetTokens: () => {},
	asAnyone: async () => ({}),
	asPerson: async (_: unknown, nsid: string) => {
		host.asked.push(nsid);
		if (nsid !== HOST_METHODS.getGroup) return {};
		if (host.hold) await new Promise<void>((resolve) => (host.release = resolve));
		if (host.fails) throw host.fails;
		return { group: { did: GROUP.did, handle: 'simcluster.net', viewer: host.viewer } };
	}
}));

const { group } = await import('./group.svelte.ts');
const { known } = await import('./known.svelte.ts');

const MEMBER: Viewer = { member: true, accepted: true, roles: [{ role: 'member' }] };
const KEPT = { v: 1, roles: ['member'], actions: [], labelSpaces: [] };
const key = `${ME} ${STANDING_KEPT_AS}`;
const asks = () => host.asked.filter((nsid) => nsid === HOST_METHODS.getGroup).length;
/** Let what is under way get as far as it can without the clock moving. */
const settle = () => vi.advanceTimersByTimeAsync(0);

function signOut() {
	me.session = null;
	me.did = null;
	group.forget(ME);
	void known.open(null);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'info').mockImplementation(() => {});
	saved.things.clear();
	saved.emptied = [];
	host.viewer = MEMBER;
	host.fails = null;
	host.hold = false;
	host.asked = [];
	signOut();
	me.session = { did: ME };
	me.did = ME;
});

afterEach(() => {
	signOut();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('a member this browser remembers', () => {
	it('is taken as one before the host has answered, and the host is asked all the same', async () => {
		saved.things.set(key, KEPT);
		host.hold = true;
		const loading = group.loadStanding();
		await settle();
		expect(group.isMember).toBe(true);
		expect(group.standing?.confirmed).toBe(true);
		expect(group.loadedFor).toBe(ME);
		expect(group.checked).toBe(false);
		expect(asks()).toBe(1);

		host.viewer = { ...MEMBER, roles: [{ role: 'member' }, { role: 'admin' }] };
		host.release();
		await loading;
		expect(group.checked).toBe(true);
		expect(group.standing?.roles).toEqual(['member', 'admin']);
		// And that is what the next visit opens on.
		expect(saved.things.get(key)).toEqual({ ...KEPT, roles: ['member', 'admin'] });
	});

	it('is shut out, with nothing kept, once the host says they are not a member any more', async () => {
		saved.things.set(key, KEPT);
		host.hold = true;
		const loading = group.loadStanding();
		await settle();
		expect(group.isMember).toBe(true);

		host.viewer = { member: false, accepted: false, roles: [] };
		host.release();
		await loading;
		expect(group.isMember).toBe(false);
		expect(group.checked).toBe(true);
		expect(saved.emptied).toEqual([ME]);
		expect(saved.things.has(key)).toBe(false);
	});

	it('keeps nobody’s name or face once the host says they are not a member any more', async () => {
		const ADA = 'did:plc:ada';
		const people = `${ME} people`;
		saved.things.set(key, KEPT);
		saved.things.set(people, { v: 1, handles: [[ADA, 'ada.example']], faces: [] });
		await known.open(ME);
		expect(known.handle(ADA)).toBe('ada.example');
		host.hold = true;
		const loading = group.loadStanding();
		await settle();
		// A face read while the rooms stood open on what was kept.
		known.learnFace(ADA, { name: 'Ada', avatar: 'https://pds.example/ada.jpg' });

		host.viewer = { member: false, accepted: false, roles: [] };
		host.release();
		await loading;
		await vi.advanceTimersByTimeAsync(10_000);
		expect(known.any).toBe(false);
		expect(known.face(ADA)).toBeUndefined();
		expect(saved.things.has(people)).toBe(false);
	});

	it('is told what there is to do, and not kept as settled, when they have yet to confirm', async () => {
		saved.things.set(key, KEPT);
		host.viewer = { ...MEMBER, accepted: false };
		await group.loadStanding();
		expect(group.isMember).toBe(true);
		expect(group.standing?.confirmed).toBe(false);
		expect(saved.things.get(key)).toBeNull();
	});

	it('stays one while the host cannot be reached, and it is asked again, less and less often', async () => {
		saved.things.set(key, KEPT);
		host.fails = new Error('Failed to fetch');
		await group.loadStanding();
		expect(group.isMember).toBe(true);
		expect(group.checked).toBe(false);
		expect(group.error).toBeNull();
		expect(asks()).toBe(1);

		await vi.advanceTimersByTimeAsync(5_000);
		expect(asks()).toBe(2);
		await vi.advanceTimersByTimeAsync(9_999);
		expect(asks()).toBe(2);
		host.fails = null;
		await vi.advanceTimersByTimeAsync(1);
		expect(asks()).toBe(3);
		expect(group.checked).toBe(true);
		expect(group.isMember).toBe(true);

		// And once it has answered, it is not asked again.
		await vi.advanceTimersByTimeAsync(120_000);
		expect(asks()).toBe(3);
	});

	it('stays one when the host is down, as when it cannot be reached', async () => {
		saved.things.set(key, KEPT);
		host.fails = new XrpcError(HOST_METHODS.getGroup, 503, null, 'Down');
		await group.loadStanding();
		expect(group.isMember).toBe(true);
		expect(group.error).toBeNull();
	});

	it('is not taken as one where the host refuses to say: it has answered', async () => {
		saved.things.set(key, KEPT);
		host.fails = new XrpcError(HOST_METHODS.getGroup, 401, 'InvalidToken', 'No');
		await group.loadStanding();
		expect(group.isMember).toBe(false);
		expect(group.standing).toBeNull();
		expect(group.loadedFor).toBe(ME);
		expect(group.error).toMatch(/sign-in/i);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(asks()).toBe(1);
	});

	it('is not asked about again once they have signed out', async () => {
		saved.things.set(key, KEPT);
		host.fails = new Error('Failed to fetch');
		await group.loadStanding();
		signOut();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(asks()).toBe(1);
		expect(group.isMember).toBe(false);
	});

	it('is not made one by what was kept, if they sign out while it is looked for', async () => {
		saved.things.set(key, KEPT);
		host.hold = true;
		const loading = group.loadStanding();
		signOut();
		await settle();
		expect(group.isMember).toBe(false);
		expect(group.loadedFor).toBeNull();
		host.release();
		await loading;
		expect(group.isMember).toBe(false);
	});
});

describe('someone this browser does not remember', () => {
	it('waits for the host, as on a first visit, and is remembered from then on', async () => {
		host.hold = true;
		const loading = group.loadStanding();
		await settle();
		expect(group.isMember).toBe(false);
		expect(group.loadedFor).toBeNull();

		host.release();
		await loading;
		expect(group.isMember).toBe(true);
		expect(group.checked).toBe(true);
		expect(saved.things.get(key)).toEqual(KEPT);
	});

	it('is not made a member by something kept that does not add up', async () => {
		saved.things.set(key, { v: 1, roles: 'admin', actions: [], labelSpaces: [] });
		host.hold = true;
		const loading = group.loadStanding();
		await settle();
		expect(group.isMember).toBe(false);
		host.release();
		await loading;
	});

	it('is left not knowing when the host cannot be reached, as before', async () => {
		host.fails = new Error('Failed to fetch');
		await group.loadStanding();
		expect(group.standing).toBeNull();
		expect(group.loadedFor).toBe(ME);
		expect(group.error).toBeTruthy();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(asks()).toBe(1);
	});
});
