import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP, HOST_METHODS } from './config.ts';
import { XrpcError } from './xrpc.ts';

/**
 * Reading someone's place in the group, and its member list, when they sign
 * out before the host has answered, or the host fails. The host is a
 * stand-in whose answers a test can hold back.
 */

const ME = 'did:plc:me';
const me = vi.hoisted(() => ({
	session: null as null | { did: string },
	did: null as string | null
}));
vi.mock('./account.svelte.ts', () => ({ account: me }));

const host = vi.hoisted(() => ({
	/** Set to hold the answers to a method until the test gives them. */
	held: {} as Record<string, () => void>,
	hold: null as string | null,
	down: false,
	/** Set for it to refuse the member list, with this status. */
	refuses: null as number | null,
	asked: [] as string[]
}));
vi.mock('./host.ts', () => ({
	forgetTokens: () => {},
	asAnyone: async () => ({}),
	asPerson: async (_: unknown, nsid: string, { query }: { query: { cursor?: string } }) => {
		host.asked.push(nsid);
		if (host.hold === nsid) await new Promise<void>((resolve) => (host.held[nsid] = resolve));
		if (host.down) throw new Error('Not reached');
		if (nsid === HOST_METHODS.getGroup) {
			const viewer = { member: true, accepted: true, roles: [{ role: 'member' }] };
			return { group: { did: GROUP.did, handle: 'simcluster.net', viewer } };
		}
		if (nsid === HOST_METHODS.listMembers) {
			if (host.refuses) throw new XrpcError(nsid, host.refuses, 'NotAuthorized', 'No');
			// Two pages.
			return query.cursor
				? { members: [{ actor: { did: 'did:plc:bo', handle: 'bo.example.com' } }] }
				: { members: [{ actor: { did: ME, handle: 'me.example.com' } }], cursor: 'next' };
		}
		return {};
	}
}));

const { group } = await import('./group.svelte.ts');
const { handleOf } = await import('./names.svelte.ts');

function signIn(did = ME) {
	me.session = { did };
	me.did = did;
}
/** What the layout does as someone signs out. */
function signOut() {
	me.session = null;
	me.did = null;
	group.forget(ME);
}
const members = () => group.members?.map((m) => m.did) ?? null;
const reads = () => host.asked.filter((nsid) => nsid === HOST_METHODS.listMembers).length;

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	host.hold = null;
	host.down = false;
	host.refuses = null;
	host.asked = [];
	signOut();
	signIn();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('an answer that comes after they have signed out', () => {
	it('does not make them a member again', async () => {
		host.hold = HOST_METHODS.getGroup;
		const loading = group.loadStanding();
		signOut();
		host.held[HOST_METHODS.getGroup]();
		await loading;
		expect(group.isMember).toBe(false);
		expect(group.loadedFor).toBeNull();
		expect(group.error).toBeNull();
	});

	it('does not bring the member list back', async () => {
		await group.loadStanding();
		host.hold = HOST_METHODS.listMembers;
		const loading = group.loadMembers();
		signOut();
		host.held[HOST_METHODS.listMembers]();
		await loading;
		expect(group.members).toBeNull();
		expect(reads()).toBe(1);
	});

	it('does not say anything went wrong, or try again, when it is a failure', async () => {
		await group.loadStanding();
		host.hold = HOST_METHODS.listMembers;
		const loading = Promise.all([group.loadMembers(), group.loadStanding()]);
		signOut();
		host.down = true;
		host.held[HOST_METHODS.listMembers]();
		await loading;
		await vi.advanceTimersByTimeAsync(300_000);
		expect(group.error).toBeNull();
		expect(reads()).toBe(1);
	});

	it('is dropped for whoever has signed in since', async () => {
		host.hold = HOST_METHODS.getGroup;
		const loading = group.loadStanding();
		signOut();
		signIn('did:plc:cy');
		host.held[HOST_METHODS.getGroup]();
		await loading;
		expect(group.standing).toBeNull();
		expect(group.loadedFor).toBeNull();
	});
});

describe('the member list', () => {
	it('is read page by page, and gives each member’s handle', async () => {
		await group.loadStanding();
		expect(group.loadedFor).toBe(ME);
		await group.loadMembers();
		expect(members()).toEqual([ME, 'did:plc:bo']);
		expect(handleOf('did:plc:bo')).toBe('bo.example.com');
		expect(handleOf('did:plc:cy')).toBeNull();
	});

	it('is read again after a failure, waiting longer each time', async () => {
		await group.loadStanding();
		host.down = true;
		await group.loadMembers();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(reads()).toBe(2);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(reads()).toBe(2);
		host.down = false;
		await vi.advanceTimersByTimeAsync(5_000);
		expect(members()).toEqual([ME, 'did:plc:bo']);
		// Read now, so nothing more is asked.
		const asked = reads();
		await vi.advanceTimersByTimeAsync(300_000);
		expect(reads()).toBe(asked);
	});

	it('is not asked for again when they are refused it, but is when the host is only busy', async () => {
		await group.loadStanding();
		host.refuses = 403;
		await group.loadMembers();
		await vi.advanceTimersByTimeAsync(300_000);
		expect(reads()).toBe(1);
		host.refuses = 429;
		await group.loadMembers();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(reads()).toBe(3);
	});

	it('stops being tried once they have signed out', async () => {
		await group.loadStanding();
		host.down = true;
		await group.loadMembers();
		signOut();
		await vi.advanceTimersByTimeAsync(300_000);
		expect(reads()).toBe(1);
	});

	it('stays as it was when reading it again fails', async () => {
		await group.loadStanding();
		await group.loadMembers();
		host.down = true;
		await group.loadMembers();
		const asked = reads();
		await vi.advanceTimersByTimeAsync(300_000);
		expect(members()).toEqual([ME, 'did:plc:bo']);
		expect(reads()).toBe(asked);
	});
});
