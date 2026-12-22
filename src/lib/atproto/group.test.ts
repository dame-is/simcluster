import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP, GROUP_METHODS, HOST_METHODS } from './config.ts';

/**
 * Joining the group, and being in it, for someone whose own server keeps
 * spaces and someone whose doesn't. The group's host is a stand-in that
 * admits whoever asks, and says who has confirmed.
 */

const me = vi.hoisted(() => ({
	session: null as null | { did: string; fetchHandler: (path: string) => Promise<Response> },
	did: null as string | null
}));
vi.mock('./account.svelte.ts', () => ({ account: me }));

const host = vi.hoisted(() => ({ member: false, accepted: false }));
vi.mock('./host.ts', () => ({
	forgetTokens: () => {},
	asAnyone: async () => ({}),
	asPerson: async (_: unknown, nsid: string) => {
		if (nsid === GROUP_METHODS.requestJoin) {
			host.member = true;
			return { status: 'admitted' };
		}
		if (nsid === HOST_METHODS.getGroup) {
			const viewer = { member: host.member, accepted: host.accepted, roles: [{ role: 'member' }] };
			return { group: { did: GROUP.did, handle: 'simcluster.net', viewer } };
		}
		return {};
	}
}));

const { group } = await import('./group.svelte.ts');
const { spaceless } = await import('./spaceless.svelte.ts');

let n = 0;
/** Sign in as someone new, whose server answers calls about spaces with this. */
function signIn(answer: (path: string) => Response) {
	const did = `did:plc:joiner${n++}`;
	const fetchHandler = vi.fn(async (path: string) => answer(path));
	me.session = { did, fetchHandler };
	me.did = did;
	return { did, asked: () => fetchHandler.mock.calls.map(([path]) => path.split('?')[0]) };
}
const noSpaces = () =>
	Response.json({ error: 'MethodNotImplemented', message: '' }, { status: 501 });

beforeEach(() => {
	host.member = false;
	host.accepted = false;
	group.forget(me.did ?? '');
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	return () => vi.restoreAllMocks();
});

describe('joining', () => {
	it('confirms on the member’s own server, and welcomes them', async () => {
		signIn(() => {
			host.accepted = true;
			return Response.json({});
		});
		await group.join();
		expect(group.standing).toMatchObject({ member: true, confirmed: true });
		expect(group.confirmedAt).toEqual(expect.any(String));
		expect(group.welcome).toBe('new');
	});

	it('lets in, and welcomes, someone whose server has nowhere to keep a confirmation', async () => {
		const { did } = signIn(noSpaces);
		await group.join();
		expect(group.standing).toMatchObject({ member: true, confirmed: false });
		expect(group.error).toBeNull();
		expect(group.welcome).toBe('new');
		expect(group.confirmedAt).toBeNull();
		expect(spaceless.has(did)).toBe(true);
	});

	it('leaves them to confirm later when it fails for another reason', async () => {
		signIn(() => new Response('', { status: 502 }));
		await group.join();
		expect(group.error).toBeNull();
		expect(group.welcome).toBeNull();
		expect(group.standing).toMatchObject({ member: true, confirmed: false });
		await group.confirm();
		expect(group.welcome).toBeNull();
	});
});

describe('loadStanding', () => {
	it('finds out whether a member who has not confirmed could, before asking them to', async () => {
		host.member = true;
		const { did, asked } = signIn(noSpaces);
		await group.loadStanding();
		expect(asked()).toEqual(['/xrpc/com.atproto.space.getDelegationToken']);
		expect(spaceless.has(did)).toBe(true);
		expect(group.loadedFor).toBe(did);
	});

	it('says nothing of someone who has signed out by the time their server answers', async () => {
		host.member = true;
		signIn(() => {
			me.session = me.did = null;
			group.forget('');
			return noSpaces();
		});
		await group.loadStanding();
		expect(group.standing).toBeNull();
		expect(group.loadedFor).toBeNull();
	});

	it('asks nothing of the server of a member who has', async () => {
		host.member = host.accepted = true;
		const { asked } = signIn(noSpaces);
		await group.loadStanding();
		expect(asked()).toEqual([]);
	});
});
