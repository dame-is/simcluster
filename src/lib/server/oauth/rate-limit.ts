/**
 * Counting requests in fixed windows. Server only.
 *
 * The count is a row per (bucket, window), bumped by a database function,
 * so it holds across server instances. Counted in each instance, it would
 * be no limit at all. If the database can't be reached the request goes
 * ahead: a limiter that takes the site down is worse than what it stops.
 */

import { getStore } from './store.ts';

export type Rule = { limit: number; windowSeconds: number };

export const LIMITS = {
	/** Starting a sign-in: per address, as no one is signed in yet. */
	login: { limit: 20, windowSeconds: 300 },
	/** Calls through the proxy: per session. A busy tab makes a few a minute. */
	xrpc: { limit: 600, windowSeconds: 60 }
} as const satisfies Record<string, Rule>;

function windowStart(windowSeconds: number): string {
	const ms = windowSeconds * 1000;
	return new Date(Math.floor(Date.now() / ms) * ms).toISOString();
}

/** Whether this request is within its bucket's limit. */
export async function allow(bucket: string, rule: Rule): Promise<boolean> {
	try {
		const hits = await getStore().rpc<number>('bump_rate_limit', {
			p_bucket: bucket,
			p_window_start: windowStart(rule.windowSeconds)
		});
		return typeof hits === 'number' ? hits <= rule.limit : true;
	} catch {
		return true;
	}
}

/**
 * Who is asking, roughly, for a request from someone not signed in.
 * `x-real-ip` first: Vercel sets it to the address it saw. The first entry
 * of `x-forwarded-for` is only a fallback for hosts that don't set it, as
 * a client could otherwise name a new one each time. The caller hashes it,
 * so no address is kept.
 */
export function callerKey(request: Request): string {
	const real = request.headers.get('x-real-ip')?.trim();
	if (real) return real;
	const forwarded = request.headers.get('x-forwarded-for');
	return (forwarded?.split(',')[0] ?? '').trim() || 'unknown';
}
