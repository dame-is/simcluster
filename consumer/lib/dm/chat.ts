/**
 * Signed in to one account with its app password, to send and read direct
 * messages on Bluesky (docs/messages.md). The account's own server takes the
 * calls and passes them on to Bluesky's chat service, which the app password
 * has to be allowed: "Allow access to your direct messages" is a box to tick
 * when one is made.
 *
 * Bluesky lets an account sign in 30 times in five minutes and 300 times a
 * day, and past that nobody can sign in to it, its owner included. So a
 * session is kept and renewed, and a sign-in that fails isn't tried again for
 * a while. After Rainshare's (announcer/src/posts.js there).
 */

import { getJson, DOC, pdsOf, type FetchJson } from '../net.ts';

/** Where the account's server passes chat calls on to. */
const CHAT = 'did:web:api.bsky.chat#bsky_chat';
/** How long before a sign-in that was refused is tried again, and one that got no answer. */
export const REFUSED_PAUSE_MS = 30 * 60_000;
export const UNANSWERED_PAUSE_MS = 5 * 60_000;

/** The account the messages come from, from consumer/.env. */
export type Sender = { did: string; password: string };

/** A call that failed: the server's name for why, and the status, 0 when there was no answer. */
export class ChatError extends Error {
	status: number;
	constructor(name: string, message: string, status: number) {
		super(message);
		this.name = name;
		this.status = status;
	}
}

/** Whether something that failed might work if it is tried again. */
export const mayPass = (e: unknown) =>
	!(e instanceof ChatError) || e.status === 0 || e.status === 429 || e.status >= 500;

type Session = { pds: string; handle: string; access: string; refresh: string };
type Call = { params?: Record<string, string>; body?: unknown; token?: string; chat?: boolean };
export type ChatOptions = { plc?: string; get?: FetchJson; fetch?: typeof fetch };

/** A session's token that has run out, and not one that was never allowed this. */
const expired = (e: unknown) =>
	e instanceof ChatError &&
	(e.name === 'ExpiredToken' || (e.name === 'InvalidToken' && !/scope/i.test(e.message)));

export class Chat {
	#sender: Sender;
	#options: ChatOptions;
	#session: Session | null = null;
	#signing: Promise<Session> | null = null;
	#renewing: Promise<Session> | null = null;
	#failed: { until: number; error: unknown } | null = null;

	constructor(sender: Sender, options: ChatOptions = {}) {
		this.#sender = sender;
		this.#options = options;
	}

	get did(): string {
		return this.#sender.did;
	}

	/** The account's handle, once signed in. */
	get handle(): string | null {
		return this.#session?.handle ?? null;
	}

	/** Read from the chat service. */
	get<T>(nsid: string, params: Record<string, string>): Promise<T> {
		return this.#as(nsid, { params });
	}

	/** Write to it. */
	post<T>(nsid: string, body: unknown): Promise<T> {
		return this.#as(nsid, { body });
	}

	async #as<T>(nsid: string, call: Call): Promise<T> {
		const session = await this.#signIn();
		try {
			return await this.#call<T>(session.pds, nsid, {
				...call,
				token: session.access,
				chat: true
			});
		} catch (e) {
			if (!expired(e)) throw e;
			const next = await this.#renew(session);
			return this.#call<T>(next.pds, nsid, { ...call, token: next.access, chat: true });
		}
	}

	#signIn(): Promise<Session> {
		if (this.#session) return Promise.resolve(this.#session);
		if (this.#failed && Date.now() < this.#failed.until) return Promise.reject(this.#failed.error);
		return (this.#signing ??= this.#newSession().finally(() => (this.#signing = null)));
	}

	async #newSession(): Promise<Session> {
		const { did, password } = this.#sender;
		try {
			const { plc, get = (url) => getJson(url, DOC) } = this.#options;
			const pds = await pdsOf(did, plc, get);
			if (!pds) throw new ChatError('NoServer', `no server found for ${did}`, 0);
			const made = await this.#call<Record<string, string>>(
				pds,
				'com.atproto.server.createSession',
				{ body: { identifier: did, password } }
			);
			this.#failed = null;
			return (this.#session = {
				pds,
				handle: made.handle,
				access: made.accessJwt,
				refresh: made.refreshJwt
			});
		} catch (e) {
			const pause = mayPass(e) ? UNANSWERED_PAUSE_MS : REFUSED_PAUSE_MS;
			this.#failed = { until: Date.now() + pause, error: e };
			throw e;
		}
	}

	/** Renew the session `stale` was, once however many calls find it has run out. */
	#renew(stale: Session): Promise<Session> {
		if (this.#session && this.#session !== stale) return Promise.resolve(this.#session);
		return (this.#renewing ??= (async () => {
			try {
				const next = await this.#call<Record<string, string>>(
					stale.pds,
					'com.atproto.server.refreshSession',
					{ body: undefined, token: stale.refresh }
				);
				return (this.#session = {
					pds: stale.pds,
					handle: next.handle ?? stale.handle,
					access: next.accessJwt,
					refresh: next.refreshJwt
				});
			} catch (e) {
				// No answer says nothing about the session, so it is kept for the next try.
				if (mayPass(e)) throw e;
				this.#session = null;
				return this.#signIn();
			}
		})().finally(() => (this.#renewing = null)));
	}

	async #call<T>(base: string, nsid: string, call: Call): Promise<T> {
		const { params, body, token, chat } = call;
		const query = params ? `?${new URLSearchParams(params)}` : '';
		const headers: Record<string, string> = { Accept: 'application/json' };
		if (body !== undefined) headers['Content-Type'] = 'application/json';
		if (token) headers.Authorization = `Bearer ${token}`;
		if (chat) headers['atproto-proxy'] = CHAT;
		let res: Response;
		let answer: any;
		try {
			res = await (this.#options.fetch ?? fetch)(`${base}/xrpc/${nsid}${query}`, {
				method: params ? 'GET' : 'POST',
				headers,
				body: body === undefined ? undefined : JSON.stringify(body),
				// The password goes to the account's own server and nowhere it points on to.
				redirect: 'error',
				signal: AbortSignal.timeout(15_000)
			});
			answer = await res.json().catch(() => null);
		} catch (e) {
			throw new ChatError('NoAnswer', String((e as Error)?.message ?? e), 0);
		}
		if (!res.ok) {
			throw new ChatError(
				typeof answer?.error === 'string' ? answer.error : `HTTP${res.status}`,
				typeof answer?.message === 'string' ? answer.message : `${nsid}: ${res.status}`,
				res.status
			);
		}
		return answer as T;
	}
}
