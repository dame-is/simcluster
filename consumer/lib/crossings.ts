/**
 * Crossings, the game played across the Map's borders (docs/crossings.md):
 * once a minute, simcluster.crossings_tick() reads what events has gained
 * and turns replies answered across a border, and new mutuals, into
 * crossings, and reads opt-out records. All of it is in the database
 * (consumer/sql/003_crossings.sql); this only calls it.
 *
 * The game is optional. On a schema without 003 the function is missing,
 * the Data API answers 404, and the clock says so once and asks again
 * hourly, so running the migration later starts the game without a
 * restart. Every other failure is thrown, for the consumer to log.
 */

import type { Log } from './log.ts';
import { StoreError, type Store } from './store.ts';

/** How long to wait before asking again for a function that wasn't there. */
export const MISSING_RETRY_MS = 60 * 60_000;

export type CrossingsOut = {
	waiting?: string;
	opted_out?: number;
	opted_in?: number;
	purged?: number;
	seasons?: { season: string; exchanges: number; mutuals: number; through: number }[];
};

export class CrossingsClock {
	#store: Pick<Store, 'rpc'>;
	#log: Log;
	/** When crossings_tick was last found missing, or null while it is there. */
	#missingAt: number | null = null;

	constructor(store: Pick<Store, 'rpc'>, log: Log) {
		this.#store = store;
		this.#log = log;
	}

	/** One minute's reading. Returns what the database said, or null when it wasn't asked or the game isn't set up. */
	async tick(now = Date.now()): Promise<CrossingsOut | null> {
		if (this.#missingAt !== null && now - this.#missingAt < MISSING_RETRY_MS) return null;
		let out: CrossingsOut;
		try {
			out = await this.#store.rpc<CrossingsOut>('crossings_tick', {});
		} catch (e) {
			if (e instanceof StoreError && e.status === 404) {
				if (this.#missingAt === null) {
					this.#log.info(
						'crossings: the schema has no crossings_tick, so Crossings is not being played. ' +
							'Run consumer/sql/003_crossings.sql to start it; asking again hourly.'
					);
				}
				this.#missingAt = now;
				return null;
			}
			throw e;
		}
		if (this.#missingAt !== null)
			this.#log.info('crossings: crossings_tick found, Crossings is on');
		this.#missingAt = null;

		const found = (out?.seasons ?? []).filter((s) => s.exchanges || s.mutuals);
		if (found.length || out?.opted_out || out?.opted_in || out?.purged) {
			this.#log.info(`crossings: ${JSON.stringify(out)}`);
		}
		return out ?? null;
	}
}
