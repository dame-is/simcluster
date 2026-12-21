/**
 * Where a device's push subscription is kept: the consumer's Supabase
 * project, through four functions anyone may call with the public key
 * (consumer/sql/004_push.sql). The table itself can't be read with that key.
 *
 * A subscription is named by its endpoint, the address its push service gave
 * it, and every call but the first carries its secret too (`auth`, which
 * only the browser and the sender know), so nobody else can change or read
 * back a device's choices by knowing where it gets its pushes.
 *
 * Pure apart from fetch, which can be handed in, so it can be tested.
 * Loaded by the service worker as well as the page.
 */

import { PUBLISHABLE_KEY, REST_URL } from '#lib/simcluster/client.ts';
import type { Kind, RelayItem } from './config.ts';

/** A subscription as the browser gives it (PushSubscription.toJSON()). */
export type SubscriptionJson = {
	endpoint?: string;
	keys?: Record<string, string>;
};

/** How a device stands with the server. */
export type Standing = {
	kinds: Kind[];
	/** The account the device is tied to, once a proof has been checked. */
	did: string | null;
	/** A proof is waiting to be checked. */
	checking: boolean;
	/** Why the last proof was refused, in the consumer's words. */
	refused: string | null;
};

type Fetch = typeof fetch;

export class PushServerError extends Error {
	status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

async function call<T>(fn: string, args: Record<string, unknown>, get: Fetch = fetch): Promise<T> {
	const res = await get(`${REST_URL}/rpc/${fn}`, {
		method: 'POST',
		headers: {
			apikey: PUBLISHABLE_KEY,
			'Content-Type': 'application/json',
			'Content-Profile': 'simcluster',
			Accept: 'application/json'
		},
		body: JSON.stringify(args),
		signal: AbortSignal.timeout(20_000)
	});
	const text = await res.text();
	if (!res.ok) {
		let message = text.slice(0, 300);
		try {
			message = JSON.parse(text)?.message ?? message;
		} catch {
			// Not JSON: the start of the text will do.
		}
		throw new PushServerError(message, res.status);
	}
	return (text ? JSON.parse(text) : null) as T;
}

function parts(sub: SubscriptionJson) {
	const endpoint = sub.endpoint;
	const p256dh = sub.keys?.p256dh;
	const auth = sub.keys?.auth;
	if (!endpoint || !p256dh || !auth)
		throw new TypeError('The subscription has no endpoint or keys');
	return { endpoint, p256dh, auth };
}

/** The server's answer, read with care: anything it doesn't say is taken as nothing. */
export function readStanding(raw: unknown): Standing | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	return {
		kinds: Array.isArray(r.kinds) ? (r.kinds.filter((k) => typeof k === 'string') as Kind[]) : [],
		did: typeof r.did === 'string' && r.did.startsWith('did:') ? r.did : null,
		checking: r.checking === true,
		refused: typeof r.refused === 'string' ? r.refused : null
	};
}

/**
 * Keep a subscription, with the kinds of notification it wants. `proof`,
 * service auth from the person's server, asks for it to be tied to their
 * account; `untie` lets it go from whoever it was tied to.
 */
export async function register(
	sub: SubscriptionJson,
	kinds: readonly Kind[],
	options: { proof?: string; untie?: boolean } = {},
	get?: Fetch
): Promise<Standing | null> {
	const { endpoint, p256dh, auth } = parts(sub);
	return readStanding(
		await call(
			'push_register',
			{
				p_endpoint: endpoint,
				p_p256dh: p256dh,
				p_auth: auth,
				p_kinds: [...kinds],
				p_proof: options.proof ?? null,
				p_untie: options.untie ?? false
			},
			get
		)
	);
}

/** How the server has a subscription, or null if it doesn't. */
export async function standing(sub: SubscriptionJson, get?: Fetch): Promise<Standing | null> {
	const { endpoint, auth } = parts(sub);
	return readStanding(await call('push_status', { p_endpoint: endpoint, p_auth: auth }, get));
}

/** Forget a subscription. */
export async function unregister(sub: SubscriptionJson, get?: Fetch): Promise<void> {
	const { endpoint, auth } = parts(sub);
	await call('push_unregister', { p_endpoint: endpoint, p_auth: auth }, get);
}

/** Put a new subscription in an old one's place, keeping its kinds and its account. */
export async function moveSubscription(
	old: SubscriptionJson,
	next: SubscriptionJson,
	get?: Fetch
): Promise<boolean> {
	const was = parts(old);
	const now = parts(next);
	return (
		(await call<boolean>(
			'push_move',
			{
				p_old_endpoint: was.endpoint,
				p_old_auth: was.auth,
				p_endpoint: now.endpoint,
				p_p256dh: now.p256dh,
				p_auth: now.auth
			},
			get
		)) === true
	);
}

/**
 * Ask for the people a write in the rooms is about to be told
 * (src/lib/push/relay.ts). `proof` is service auth from the writer's server
 * for RELAY_METHOD; the consumer checks it before anyone is told. The
 * answer says nothing about who has notifications on.
 */
export async function relay(
	proof: string,
	items: readonly RelayItem[],
	get?: Fetch
): Promise<void> {
	await call('push_relay', { p_proof: proof, p_items: items }, get);
}
