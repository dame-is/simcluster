import { SvelteMap } from 'svelte/reactivity';
import { readDescription, type Description } from './hosts.ts';

/**
 * Each server the Directory's accounts are on, asked from the visitor's
 * browser whether it takes new accounts: its public
 * com.atproto.server.describeServer, which needs no sign-in. A server can
 * open or close its doors any day, so the answer is asked for each visit
 * rather than kept in the graph file, and kept only for the visit.
 *
 * Asking is a plain GET to each server, so each one sees the visitor's
 * address, as with any page that loads something from it.
 */

/** How long a server has to answer before it is given up on. */
const TIMEOUT_MS = 10_000;
/** How many servers are asked at once. */
const LANES = 6;

export type Asked =
	| { state: 'asking' }
	| { state: 'answered'; description: Description }
	/** No answer in time, an error, or something that wasn't a description. */
	| { state: 'failed' };

/** What each server said, by name. A server not in it has not been asked yet. */
export const answers = new SvelteMap<string, Asked>();

const queue: string[] = [];
let flying = 0;

/** Ask the servers not asked yet. Their answers arrive in `answers`. */
export function askHosts(names: readonly string[]) {
	for (const name of names) {
		if (!name || answers.has(name)) continue;
		answers.set(name, { state: 'asking' });
		queue.push(name);
	}
	pump();
}

/** Ask a server again, after it failed to answer. */
export function askAgain(name: string) {
	if (answers.get(name)?.state === 'asking') return;
	answers.delete(name);
	askHosts([name]);
}

function pump() {
	while (flying < LANES && queue.length) {
		flying++;
		void ask(queue.shift()!).finally(() => {
			flying--;
			pump();
		});
	}
}

async function ask(name: string) {
	try {
		const res = await fetch(`https://${name}/xrpc/com.atproto.server.describeServer`, {
			credentials: 'omit',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (!res.ok) throw new Error(String(res.status));
		const description = readDescription(await res.json());
		answers.set(name, description ? { state: 'answered', description } : { state: 'failed' });
	} catch {
		answers.set(name, { state: 'failed' });
	}
}
