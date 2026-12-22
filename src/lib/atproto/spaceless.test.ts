import { describe, expect, it, vi } from 'vitest';
import { SpaceClient } from '@atproto/lex-space';
import * as net from '#lib/lexicons/net.ts';
import type { HostSpace } from './by-host.ts';
import { ROOMS_SPACE } from './config.ts';
import { MemberReads, spaceless } from './spaceless.svelte.ts';
import { keepsNoSpaces, spaceFailure, XrpcError } from './xrpc.ts';

/** What Tranquil 0.10.0 answered any method of com.atproto.space with, on 22 December 2026. */
const TRANQUIL = () =>
	Response.json(
		{ error: 'MethodNotImplemented', message: 'Method not implemented.' },
		{ status: 501 }
	);
/** What a reference PDS says when it would pass a method on and the sign-in has no `rpc:` permission for it. */
const PASSES_ON = () =>
	Response.json(
		{
			error: 'ScopeMissingError',
			message:
				'Missing required scope "rpc:com.atproto.space.getDelegationToken?aud=did:web:api.bsky.app%23bsky_appview"'
		},
		{ status: 403 }
	);
/** The same refusal from one that keeps spaces: this sign-in was not given the space. */
const NOT_GRANTED = () =>
	Response.json(
		{ error: 'ScopeMissingError', message: 'Missing required scope "space:net.simcluster.rooms"' },
		{ status: 403 }
	);

/** Someone new each time, since what is learnt of a server is remembered. */
let n = 0;
const person = (answer: () => Response) => ({
	did: `did:plc:person${n++}` as const,
	fetchHandler: vi.fn(async () => answer())
});

/** Reading the rooms as them, with the space library itself, and a host that lists one repo. */
function reads(session: ReturnType<typeof person>) {
	const own = SpaceClient.openSpace(net.simcluster.rooms.main, ROOMS_SPACE, { agent: session });
	const host = {
		writers: vi.fn(async function* () {
			yield { repo: 'did:plc:ada' };
		})
	};
	return { reads: new MemberReads(session, own, host as unknown as HostSpace), host, own };
}
async function all<T>(list: AsyncIterable<T>) {
	const out: T[] = [];
	for await (const one of list) out.push(one);
	return out;
}

describe('MemberReads', () => {
	it.each([
		['Tranquil', TRANQUIL],
		['a reference PDS from before spaces', PASSES_ON]
	])('reads from the group’s host for someone on %s', async (_, answer) => {
		const session = person(answer);
		const { reads: space, host } = reads(session);
		expect(spaceless.has(session.did)).toBe(false);
		expect(await all(space.writers())).toEqual([{ repo: 'did:plc:ada' }]);
		expect(spaceless.has(session.did)).toBe(true);
		// Known now, so their server is not asked again.
		const asked = session.fetchHandler.mock.calls.length;
		await all(space.writers());
		expect(session.fetchHandler.mock.calls).toHaveLength(asked);
		expect(host.writers).toHaveBeenCalledTimes(2);
	});

	it('leaves a sign-in that was not given the space to be told so', async () => {
		const session = person(NOT_GRANTED);
		const { reads: space, host } = reads(session);
		await expect(all(space.writers())).rejects.toMatchObject({ error: 'ScopeMissingError' });
		expect(host.writers).not.toHaveBeenCalled();
		expect(spaceless.has(session.did)).toBe(false);
	});

	it('does not put it down to their server when it was the group’s host that failed', async () => {
		const session = person(() => Response.json({ token: 'a.b.c' }));
		const { reads: space, host, own } = reads(session);
		vi.spyOn(own, 'writers').mockImplementation(() => {
			throw new XrpcError('com.atproto.space.listWriters', 501, 'MethodNotImplemented', '');
		});
		await expect(all(space.writers())).rejects.toMatchObject({ status: 501 });
		expect(host.writers).not.toHaveBeenCalled();
		expect(spaceless.has(session.did)).toBe(false);
	});
});

describe('spaceless', () => {
	it('is found out by asking, and says nothing of a server that failed some other way', async () => {
		const on = person(TRANQUIL);
		expect(await spaceless.ask(on)).toBe(true);
		expect(spaceless.has(on.did)).toBe(true);
		for (const answer of [
			NOT_GRANTED,
			() => Response.json({ token: 'a.b.c' }),
			() => new Response('', { status: 502 })
		]) {
			const other = person(answer);
			expect(await spaceless.ask(other)).toBe(false);
			expect(spaceless.has(other.did)).toBe(false);
		}
		expect(spaceless.has(null)).toBe(false);
	});
});

describe('keepsNoSpaces', () => {
	const nsid = 'com.atproto.space.getRecord';
	it('knows a server with no spaces from one that refuses', () => {
		const nowhere = `No service configured for ${nsid}`;
		expect(keepsNoSpaces(new XrpcError(nsid, 400, 'InvalidRequest', nowhere))).toBe(true);
		expect(keepsNoSpaces(new XrpcError(nsid, 501, null, ''))).toBe(true);
		expect(keepsNoSpaces(new XrpcError(nsid, 400, 'InvalidRequest', 'Bad rkey'))).toBe(false);
		expect(keepsNoSpaces(new XrpcError(nsid, 403, 'InsufficientScope', ''))).toBe(false);
		expect(keepsNoSpaces(new TypeError('Failed to fetch'))).toBe(false);
	});

	it('has the settings kept in this browser rather than asked for again', () => {
		const passesOn = new XrpcError(
			nsid,
			403,
			'ScopeMissingError',
			`Missing required scope "rpc:${nsid}?aud=x"`
		);
		expect(spaceFailure(passesOn)).toBe('unsupported');
		expect(spaceFailure(new XrpcError(nsid, 403, 'ScopeMissingError', ''))).toBe('denied');
	});
});
