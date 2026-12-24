/**
 * The sign-in this browser keeps, stood in for while it is picked up
 * (./account.svelte.ts). Picking one up takes a moment: the OAuth library is
 * fetched, the session is read, and most times its server is asked something
 * before it can be used. Whose it is was known all along, so the page takes
 * them as signed in at once, on this, and what the browser kept of the rooms
 * shows meanwhile (./rooms.svelte.ts).
 *
 * It answers for the session wherever one is taken. A request made through
 * it waits for the session and goes through that when it comes, unless
 * whoever asked gives up first. If the sign-in can't be picked up, whatever
 * waited fails, and the page shows them signed out.
 *
 * Pure, so it can be tested.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';

type Did = OAuthSession['did'];
type Path = Parameters<OAuthSession['fetchHandler']>[0];
type Init = Parameters<OAuthSession['fetchHandler']>[1];

export class KeptSignIn {
	/** Whose sign-in it is. */
	readonly did: Did;
	#session: OAuthSession | null = null;
	#coming: Promise<OAuthSession>;
	#came!: (session: OAuthSession) => void;
	#failed!: (why: unknown) => void;

	constructor(did: string) {
		this.did = did as Did;
		this.#coming = new Promise((came, failed) => {
			this.#came = came;
			this.#failed = failed;
		});
		// Nothing may be waiting when it fails: that is not an error nobody met.
		this.#coming.catch(() => {});
	}

	get sub(): Did {
		return this.did;
	}

	/** Their sign-in server, as the session has it. Not known until it is picked up. */
	get server(): OAuthSession['server'] | undefined {
		return this.#session?.server;
	}

	/** What that server says of itself, which is not known until then either. */
	get serverMetadata(): OAuthSession['serverMetadata'] | undefined {
		return this.#session?.serverMetadata;
	}

	/** A request to their server, signed as them: it waits for the session. */
	async fetchHandler(pathname: Path, init?: Init): Promise<Response> {
		const session = await this.#wait(init?.signal);
		return session.fetchHandler(pathname, init);
	}

	/** What the sign-in was granted, as its server says, once there is a session to ask with. */
	async getTokenInfo(
		refresh?: Parameters<OAuthSession['getTokenInfo']>[0]
	): ReturnType<OAuthSession['getTokenInfo']> {
		return (await this.#wait()).getTokenInfo(refresh);
	}

	async signOut(): Promise<void> {
		return (await this.#wait()).signOut();
	}

	/** The session has been picked up: what waited goes through it, and so does all that follows. */
	arrive(session: OAuthSession) {
		this.#session = session;
		this.#came(session);
	}

	/** It could not be picked up: what waited fails, and so does anything asked after. */
	fail(why: unknown) {
		this.#failed(why);
	}

	/**
	 * This, for everything that takes a session. The site asks nothing more
	 * of one than what is here.
	 */
	asSession(): OAuthSession {
		return this as unknown as OAuthSession;
	}

	/** The session, when it comes. Whoever gives up waiting (`signal`) is let go at once. */
	#wait(signal?: AbortSignal | null): Promise<OAuthSession> {
		if (this.#session) return Promise.resolve(this.#session);
		if (!signal) return this.#coming;
		if (signal.aborted) return Promise.reject(signal.reason);
		return new Promise((resolve, reject) => {
			const gaveUp = () => reject(signal.reason);
			signal.addEventListener('abort', gaveUp, { once: true });
			this.#coming.then(resolve, reject).finally(() => signal.removeEventListener('abort', gaveUp));
		});
	}
}
