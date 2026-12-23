/**
 * Members' scores at the games made elsewhere (./elsewhere.ts), read while
 * the Arcade is open.
 *
 * A relay says which accounts hold any of a game's records, and only the
 * members among those are read, each from their own server, signed out, as
 * their faces are (src/lib/atproto/faces.svelte.ts). So no one server is
 * asked about the members of the group. The member looking is read whatever
 * the relay says, since it may not have heard of a first score yet.
 *
 * They are read again when the tab is looked at again, since a member who
 * has gone off to play comes back to the Arcade with a new score.
 */

import { nameOf } from '#lib/atproto/names.svelte.ts';
import { serverOf } from '#lib/atproto/servers.ts';
import { hidden } from '#lib/blocks/hidden.svelte.ts';
import { listPage, pool, reposWith } from '#lib/listening/read.ts';
import {
	ELSEWHERE,
	ELSEWHERE_IDS,
	finishesOf,
	playersAmong,
	type ElsewhereId,
	type Finish,
	type Placed
} from './elsewhere.ts';

/** `failed`: the relay couldn't say who has played, so only what was read before shows, if anything was. */
export type Reading = 'reading' | 'read' | 'failed';

/** How many servers are read from at once. */
const LANES = 6;
/** The most pages of 100 read from one account. */
const MOST_PAGES = 10;
/** How soon after the last reading coming back to the tab begins another. */
const AGAIN_MS = 10_000;

class ElsewhereScores {
	/** Whose these are read for: the member signed in. */
	#for: string | null = null;
	#members: ReadonlySet<string> = new Set();
	#busy = false;
	#lastAt = 0;
	#status = $state.raw<Partial<Record<ElsewhereId, Reading>>>({});
	/** Each game's scores, by the account whose they are. */
	#finishes = $state.raw<Partial<Record<ElsewhereId, ReadonlyMap<string, readonly Finish[]>>>>({});
	/** How many accounts' scores couldn't be read, the last time. */
	#missed = $state.raw<Partial<Record<ElsewhereId, number>>>({});

	/** `reading` lasts until it is known of everyone with a score whether a block hides them. */
	status(game: ElsewhereId): Reading {
		const status = this.#status[game] ?? 'reading';
		const waiting = [...(this.#finishes[game]?.keys() ?? [])].some(
			(did) => hidden.sight(did) === 'wait'
		);
		return status === 'read' && waiting ? 'reading' : status;
	}

	missed(game: ElsewhereId): number {
		return this.#missed[game] ?? 0;
	}

	/** The scores at a game that this member sees: a hidden member's are left out, as on every board. */
	scores(game: ElsewhereId): Placed[] {
		return [...(this.#finishes[game]?.values() ?? [])]
			.flat()
			.filter(({ did }) => hidden.sight(did) === null)
			.map((finish) => ({ ...finish, by: { id: finish.did, name: nameOf(finish.did) } }));
	}

	/** The Arcade is open for this member. Reads the scores, unless it just has. */
	open(me: string, members: ReadonlySet<string>) {
		if (me !== this.#for) {
			this.#for = me;
			this.#lastAt = 0;
			this.#status = {};
			this.#finishes = {};
			this.#missed = {};
		}
		this.#members = members;
		if (Date.now() - this.#lastAt >= AGAIN_MS) void this.read();
	}

	async read() {
		const me = this.#for;
		if (!me || this.#busy) return;
		this.#busy = true;
		this.#lastAt = Date.now();
		await Promise.all(ELSEWHERE_IDS.map((game) => this.#read(game, me)));
		this.#busy = false;
		// Someone else signed in meanwhile, and was turned away above.
		if (this.#for !== me) void this.read();
	}

	async #read(game: ElsewhereId, me: string) {
		const { collection } = ELSEWHERE[game];
		// What was read before stays up while it is read again.
		if (this.#status[game] === 'failed') this.#status = { ...this.#status, [game]: 'reading' };
		const holders = await reposWith(collection).catch(() => null);
		const before = this.#finishes[game] ?? new Map<string, readonly Finish[]>();
		const dids = playersAmong(holders ?? new Set(before.keys()), this.#members, me);
		const found = new Map<string, readonly Finish[]>();
		let missed = 0;
		await pool(dids, LANES, async (did) => {
			try {
				const finishes = await finishesFrom(game, did);
				if (finishes.length) found.set(did, finishes);
			} catch {
				missed++;
				const held = before.get(did);
				if (held) found.set(did, held);
			}
		});
		if (this.#for !== me) return;
		// A member can have a score here and never have written in the rooms.
		hidden.watch([...found.keys()]);
		this.#finishes = { ...this.#finishes, [game]: found };
		this.#missed = { ...this.#missed, [game]: missed };
		this.#status = { ...this.#status, [game]: holders ? 'read' : 'failed' };
	}
}

/** Every score at a game in one account, from its own server. */
async function finishesFrom(game: ElsewhereId, did: string): Promise<Finish[]> {
	const host = await serverOf(did);
	if (!host) throw new Error('No server for this account.');
	const out: Finish[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < MOST_PAGES; page++) {
		const { records, cursor: next } = await listPage(host, did, ELSEWHERE[game].collection, cursor);
		out.push(...finishesOf(game, did, records, Date.now()));
		cursor = next;
		if (!cursor) break;
	}
	return out;
}

export const elsewhere = new ElsewhereScores();
