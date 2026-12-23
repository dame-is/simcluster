/**
 * How the group's spaces find each member's server: one resolver between
 * all of them, since @atproto/lex-space makes one for each space otherwise,
 * so a member's DID document is fetched once a visit. What it finds is passed
 * on to ./servers.ts, for reading their blocks and their face, and whatever
 * asks there for a server from now on asks through this, so the two do not
 * each fetch the same document. Loaded only with the space library, for
 * someone signed in.
 */

import { createDidResolver, type AtprotoDidResolver, type Did } from '@atproto-labs/did-resolver';
import { pdsOf } from './faces.ts';
import { learnServer, lookUpWith } from './servers.ts';

const documents = createDidResolver();

export const didResolver: AtprotoDidResolver = {
	async resolve(did, options) {
		const found = await documents.resolve(did, options);
		learnServer(did, pdsOf(found));
		return found;
	}
};

lookUpWith((did, signal) => documents.resolve(did as Did, { signal }));
