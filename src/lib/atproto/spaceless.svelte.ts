/**
 * Whether the signed-in person's own server keeps spaces. Most atproto
 * servers do since the Spaces beta. Some don't yet: Tranquil, as of its
 * version 0.10.0, and reference PDSes that have not been updated.
 *
 * It matters because what a member writes in the rooms is kept on their own
 * server, in a space, and it is their own server that vouches for them to
 * the group's host so that they may read everyone else's. Someone whose
 * server can't is still a member, if the group has made them one, and the
 * host still tells them what is in the rooms (./by-host.ts). So they can
 * come in and read, and not write.
 *
 * No server says beforehand that it keeps spaces: neither what it says
 * about signing in nor `describeServer` tells. So it is found out by a call
 * that fails for that reason, and remembered until the page is loaded again
 * and no longer. The day their server does keep spaces, their next visit is
 * like anyone's.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import type { SpaceClient } from '@atproto/lex-space';
import type { HostSpace } from './by-host.ts';
import { MEMBERS_SPACE } from './config.ts';
import type { Reads } from './copy.ts';
import { keepsNoSpaces, own } from './xrpc.ts';

/** What someone is told when they try to write. RoomNotice.svelte says the same with their server's name. */
export const CANNOT_WRITE =
	'Your server doesn’t keep spaces yet, and that is where what you write here would go. You can read, but not write.';

/** What they are told where someone else would choose who sees where they are. That is a record in the rooms as well. */
export const NOBODY_SEES =
	'Nobody sees where you are, or a status: both are kept in a space on your own server, and yours doesn’t keep spaces yet.';

class Spaceless {
	#dids = $state.raw<ReadonlySet<string>>(new Set());

	/** Whether this person's server is known to keep no spaces. */
	has(did: string | null | undefined): boolean {
		return !!did && this.#dids.has(did);
	}

	/**
	 * Learn from a failed call to this person's own server, about a space:
	 * whether that is why it failed. Only from a call to theirs: a space is
	 * read from other servers too, and what those lack says nothing of it.
	 */
	learn(did: string, e: unknown): boolean {
		if (!keepsNoSpaces(e)) return false;
		if (!this.has(did)) this.#dids = new Set([...this.#dids, did]);
		return true;
	}

	/**
	 * Ask this person's server, where it matters before anything else has had
	 * a reason to: for the token that would vouch for them in the group's
	 * members space, which every sign-in may ask for. Any other failure says
	 * nothing about it.
	 */
	async ask(session: Asker): Promise<boolean> {
		if (this.has(session.did)) return true;
		try {
			await own(session, 'com.atproto.space.getDelegationToken', {
				query: { space: MEMBERS_SPACE }
			});
			return false;
		} catch (e) {
			return this.learn(session.did, e);
		}
	}
}

export const spaceless = new Spaceless();

type Asker = Pick<OAuthSession, 'did' | 'fetchHandler'>;
type Own = Pick<SpaceClient, 'writers' | 'pullRepo' | 'getRecord' | 'getBlob'>;
type Did = `did:${string}:${string}`;

/**
 * Reading one of the group's spaces as a member, whichever way works for
 * them: from each writer's own server, or, once their own server turns out
 * to keep no spaces, from the group's host alone. The first thing asked of a
 * space is who has written in it, and that needs their server's word, so
 * that is where it is found out. The group's host is asked in the same
 * breath, so before a failure is put down to their server, it is asked
 * again by itself.
 */
export class MemberReads implements Reads {
	#session: Asker;
	#own: Own;
	#host: HostSpace;

	constructor(session: Asker, own: Own, host: HostSpace) {
		this.#session = session;
		this.#own = own;
		this.#host = host;
	}

	get #byHost(): boolean {
		return spaceless.has(this.#session.did);
	}

	async *writers(asked: Parameters<Reads['writers']>[0] = {}) {
		if (!this.#byHost) {
			try {
				yield* this.#own.writers(asked);
				return;
			} catch (e) {
				if (!keepsNoSpaces(e) || !(await spaceless.ask(this.#session))) throw e;
			}
		}
		yield* this.#host.writers(asked);
	}

	pullRepo(asked: Parameters<Reads['pullRepo']>[0]) {
		return this.#byHost ? this.#host.pullRepo(asked) : this.#own.pullRepo(asked);
	}

	/** One record from someone's repo. */
	async getRecord(
		collection: Parameters<Own['getRecord']>[0],
		rkey: string,
		asked: { repo: Did; signal?: AbortSignal }
	): Promise<{ body: { value: unknown } }> {
		return this.#byHost
			? this.#host.getRecord(collection, rkey, asked)
			: this.#own.getRecord(collection, rkey, asked);
	}

	/** A picture from someone's repo, checked against its CID. */
	async getBlob(asked: { repo: Did; cid: string }): Promise<{ body: unknown; encoding: unknown }> {
		return this.#byHost ? this.#host.getBlob(asked) : this.#own.getBlob(asked);
	}
}
