/**
 * How much a server will still take from this person, and when to leave it
 * alone.
 *
 * The reference PDS counts requests by internet address: 3,000 in five
 * minutes, from every browser, tab and app on the connection together. Two
 * browsers can't tell each other how much they have used, but the server
 * tells each of them, on every answer, how much is left for all of them
 * (`RateLimit-Remaining`, and the headers beside it). So the site listens to
 * that, for the person's own server, and what it asks for on its own
 * account, such as new notifications and the member's blocks
 * (src/lib/notifications, src/lib/blocks), waits while there is little left.
 * What the person does themselves is sent all the same, and has the rest.
 *
 * A server that refuses (429) says when to come back (`Retry-After`), and
 * the rooms wait that long before they read again (./rooms.svelte.ts,
 * ./pool.svelte.ts). The group's host says how much it has had only then.
 *
 * Every time is passed in, and nothing here makes a request, so it can be
 * tested. A server that sends none of these headers is taken to have room.
 */

/** Below this share of what a server allows, what is left is kept for what the person does. */
const SPARE = 0.25;
/** How long to wait when a refusal doesn't say. */
const UNSAID_MS = 60_000;
/**
 * The longest to go without asking, whatever was said: the reference PDS's
 * window. The visitor's clock may be wrong, or they may have moved to
 * another connection, and one request finds out.
 */
const LONGEST_MS = 5 * 60_000;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A header holding a number of 0 or more, or null. */
function numberIn(headers: Headers, name: string): number | null {
	const raw = headers.get(name)?.trim();
	if (!raw) return null;
	const n = Number(raw);
	return Number.isFinite(n) && n >= 0 ? n : null;
}

/** How long a refusal asks to be left alone for: seconds, or a date. Null when it doesn't say. */
function retryAfter(headers: Headers, now: number): number | null {
	const seconds = numberIn(headers, 'retry-after');
	if (seconds !== null) return seconds * 1000;
	const date = Date.parse(headers.get('retry-after') ?? '');
	return Number.isNaN(date) ? null : Math.max(0, date - now);
}

/**
 * How long until the server counts from nothing again. The reference PDS
 * gives a date in seconds; the header's draft standard, seconds from now.
 */
function resetIn(headers: Headers, now: number): number | null {
	const reset = numberIn(headers, 'ratelimit-reset');
	if (reset === null) return null;
	return Math.max(0, reset > 1e9 ? reset * 1000 - now : reset * 1000);
}

/**
 * How long an answer says to hold back what nobody asked for: until it said
 * to come back, for a refusal, and until it counts afresh, when little is
 * left. 0 when there is room, and null when it doesn't say.
 */
export function holdFor(res: Pick<Response, 'status' | 'headers'>, now: number): number | null {
	const { status, headers } = res;
	if (status === 429) {
		return Math.min(LONGEST_MS, retryAfter(headers, now) ?? resetIn(headers, now) ?? UNSAID_MS);
	}
	const limit = numberIn(headers, 'ratelimit-limit');
	const left = numberIn(headers, 'ratelimit-remaining');
	if (!limit || left === null) return null;
	if (left >= limit * SPARE) return 0;
	return Math.min(LONGEST_MS, resetIn(headers, now) ?? 0);
}

/** What each server last said, by its origin. */
export class Limits {
	#until = new Map<string, number>();

	/**
	 * Take note of an answer. Only reads count: a write is also counted by
	 * the hour and the day, for the account, and running low on those is no
	 * reason to stop reading.
	 */
	hear(
		res: Pick<Response, 'status' | 'headers' | 'url'>,
		method: string = 'GET',
		now: number = Date.now()
	) {
		if (method.toUpperCase() !== 'GET' || !URL.canParse(res.url)) return;
		const { origin } = new URL(res.url);
		const hold = holdFor(res, now);
		if (hold === null) return;
		if (hold) this.#until.set(origin, now + hold);
		else this.#until.delete(origin);
	}

	/** Whether a server has room for something the person didn't ask for themselves. */
	spare(server: string, now: number = Date.now()): boolean {
		if (!URL.canParse(server)) return true;
		return (this.#until.get(new URL(server).origin) ?? 0) <= now;
	}
}

export const limits = new Limits();

/** Take note of every answer a sign-in gets from the person's own server, whoever asks through it. */
export function listen(session: {
	fetchHandler(url: string, init?: RequestInit): Promise<Response>;
}) {
	const ask = session.fetchHandler.bind(session);
	session.fetchHandler = async (url, init) => {
		const res = await ask(url, init);
		limits.hear(res, init?.method);
		return res;
	};
}

/** How long a refusal for too many requests said to wait, or null: another failure, or one that didn't say. */
function said(e: unknown, now: number): number | null {
	if (!e || typeof e !== 'object') return null;
	const { status, response } = e as { status?: unknown; response?: { headers?: unknown } };
	const headers = response?.headers;
	if (status !== 429 || !(headers instanceof Headers)) return null;
	return retryAfter(headers, now) ?? resetIn(headers, now);
}

/**
 * How long to leave it before trying again after this failure, when it was
 * a refusal for too many requests that said; otherwise 0, for whoever asked
 * to go by their own waits.
 */
export function waitAfter(e: unknown, now: number = Date.now()): number {
	return Math.min(LONGEST_MS, said(e, now) ?? 0);
}

/** A wait, in words. */
function inWords(ms: number): string {
	const minutes = Math.ceil(ms / MINUTE);
	if (minutes <= 1) return 'in a minute';
	if (minutes < 90) return `in about ${minutes} minutes`;
	return `in about ${Math.round(ms / HOUR)} hours`;
}

/**
 * Words for something refused because there have been too many requests, by
 * the person's own server or the group's host. It may be counting their
 * account's writes, or everything from their connection, and doesn't say
 * which.
 */
export function tooMany(e: unknown, now: number = Date.now()): string {
	const ms = said(e, now);
	const when = ms === null ? 'in a few minutes' : inWords(ms);
	return `There have been too many requests from your account or your connection just now. Try again ${when}.`;
}

/**
 * Words for a room that couldn't be read for the same reason, by the
 * group's host or the person's own server. It is read again by itself
 * after `wait` (waitAfter).
 */
export const tooManyToRead = (what: string, wait: number) =>
	`There have been too many requests from your connection just now. ${what} will be read again ${inWords(wait)}.`;
