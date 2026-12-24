/**
 * Asking Pairwise something as the signed-in person. Their own server signs a
 * token for Pairwise's room and the one method, good for five minutes, and
 * that is how Pairwise knows who is asking (docs/pairwise.md). A person opens
 * this room now and then rather than all day, so a token is asked for each
 * time and none is kept.
 */

import { PAIRWISE } from '#lib/atproto/config.ts';
import {
	missingScope,
	own,
	refusalOf,
	remote,
	XrpcError,
	type Fetcher
} from '#lib/atproto/xrpc.ts';
import { readView, type View } from './room.ts';

const LIFETIME_S = 300;
const SIGN = 'com.atproto.server.getServiceAuth';

export type Method = keyof typeof PAIRWISE.methods;

/** Every method answers with the room as it is now. `body` is for the ones that change it. */
export async function askPairwise(
	session: Fetcher,
	method: Method,
	body?: Record<string, unknown>
): Promise<View> {
	const nsid = PAIRWISE.methods[method];
	const exp = Math.floor(Date.now() / 1000) + LIFETIME_S;
	const { token } = await own<{ token: string }>(session, SIGN, {
		query: { aud: PAIRWISE.audience, lxm: nsid, exp }
	});
	const view = readView(await remote(PAIRWISE.origin, nsid, { token, body }));
	if (!view) throw new XrpcError(nsid, 200, null, 'Not an answer the room knows');
	return view;
}

/** Whether a failure was the person's own server saying this sign-in may not ask Pairwise. */
export function notAllowedToAsk(e: unknown): boolean {
	if (!(e instanceof XrpcError) || e.nsid !== SIGN) return false;
	const { error, status } = refusalOf(e);
	return missingScope(error) || status === 401 || status === 403;
}

/** Whether a failure was the person's own server's, and not Pairwise's. */
export const ownServerFailed = (e: unknown) => e instanceof XrpcError && e.nsid === SIGN;
