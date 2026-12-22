/**
 * How the group's spaces find each member's server: one resolver between
 * all of them (@atproto/lex-space makes one for each space otherwise), so
 * a member's DID document is fetched once a visit however many spaces they
 * have written in. What it finds is passed on to ./servers.ts, so reading
 * their blocks and their face does not fetch it again either.
 *
 * Loaded only with the space library, for someone signed in.
 */

import { createDidResolver, type AtprotoDidResolver } from '@atproto-labs/did-resolver';
import { pdsOf } from './faces.ts';
import { learnServer } from './servers.ts';

const documents = createDidResolver();

export const didResolver: AtprotoDidResolver = {
	async resolve(did, options) {
		const found = await documents.resolve(did, options);
		learnServer(did, pdsOf(found));
		return found;
	}
};
