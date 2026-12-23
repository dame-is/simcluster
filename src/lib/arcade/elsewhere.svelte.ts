/**
 * Members' scores at the games made elsewhere (./elsewhere.ts), read while
 * the Arcade is open, or while it is the room picked on Home, whose card
 * says who is top of the standings (src/lib/floor/Inspector.svelte).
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

import { untrack } from 'svelte';
import { group } from '#lib/atproto/group.svelte.ts';
import { nameOf } from '#lib/atproto/names.svelte.ts';
import { serverOf } from '#lib/atproto/servers.ts';
import { hidden } from '#lib/blocks/hidden.svelte.ts';
import { listPage, pool, reposWith } from '#lib/listening/read.ts';
import type { OtherBoard } from './board.ts';
import {
	boardsOf,
	ELSEWHERE,
	ELSEWHERE_IDS,
	finishesOf,
	playersAmong,
	type ElsewhereId,
	type Finish,
	type Placed
} from './elsewhere.ts';

/**
 * `failed`: the relay couldn't say who has played, or the group's host who
 * the members are, so only what was read before shows, if anything was.
 */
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
	/** The games a relay has answered for, at least once. */
	#whole = $state.raw<Partial<Record<ElsewhereId, boolean>>>({});

	/** `reading` lasts until it is known of everyone with a score whether a block hides them. */
	status(game: ElsewhereId): Reading {
		if (!group.roster && group.membersFailed) return 'failed';
		const status = this.#status[game] ?? 'reading';
		const waiting = [...(this.#finishes[game]?.keys() ?? [])].some(
			(did) => hidden.sight(did) === 'wait'
		);
		return status === 'read' && waiting ? 'reading' : status;
	}

	/** The same for all the games at once, for the standings, which are short until every one is read. */
	get all(): Reading {
		const each = ELSEWHERE_IDS.map((game) => this.status(game));
		return each.includes('failed') ? 'failed' : each.includes('reading') ? 'reading' : 'read';
	}

	missed(game: ElsewhereId): number {
		return this.#missed[game] ?? 0;
	}

	/**
	 * Whether what there is of a game's boards can be gone by: who is in
	 * front, and where the member looking stands. It can once everyone's
	 * scores have been read, and still can if a later reading fails, since
	 * what was read stays. It can't while they are being read, or when the
	 * relays never answered: the member's own scores are read whatever the
	 * relay says, and one score alone would have them leading every board.
	 */
	sure(game: ElsewhereId): boolean {
		const status = this.status(game);
		return status === 'read' || (status === 'failed' && !!this.#whole[game]);
	}

	/** The scores at a game that this member sees: a hidden member's are left out, as on every board. */
	scores(game: ElsewhereId): Placed[] {
		return [...(this.#finishes[game]?.values() ?? [])]
			.flat()
			.filter(({ did }) => hidden.sight(did) === null)
			.map((finish) => ({ ...finish, by: { id: finish.did, name: nameOf(finish.did) } }));
	}

	/**
	 * Every board at these games, as the standings count them. A game whose
	 * boards can't be gone by is left out, so that the member's own score,
	 * read alone, doesn't come first on a board nobody else's was read for.
	 */
	get boards(): OtherBoard[] {
		return ELSEWHERE_IDS.filter((game) => this.sure(game)).flatMap((game) =>
			boardsOf(game, this.scores(game))
		);
	}

	/**
	 * The scores are wanted, for this member. Reads them, unless it just has,
	 * or it isn't known yet who is signed in or who the members are. An
	 * effect can call it: it follows only what it is given.
	 */
	open(me: string | undefined, members: ReadonlySet<string> | null) {
		if (me && members) untrack(() => this.#open(me, members));
	}

	#open(me: string, members: ReadonlySet<string>) {
		if (me !== this.#for) {
			this.#for = me;
			this.#lastAt = 0;
			this.#status = {};
			this.#finishes = {};
			this.#missed = {};
			this.#whole = {};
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
		if (holders) this.#whole = { ...this.#whole, [game]: true };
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
