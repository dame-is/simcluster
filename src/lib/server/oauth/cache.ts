/**
 * A small cache that lives as long as one server instance. Server only.
 *
 * Whatever uses it must work just as well without it: a miss only costs a
 * database read. When it fills up it empties rather than tracking which
 * entry is oldest, which is plenty for an instance that lives minutes.
 */

type Entry<V> = { value: V; until: number };

export class TtlCache<V> {
	private readonly map = new Map<string, Entry<V>>();

	constructor(
		private readonly ttlMs: number,
		private readonly max: number
	) {}

	get(key: string): V | undefined {
		const hit = this.map.get(key);
		if (!hit) return undefined;
		if (hit.until <= Date.now()) {
			this.map.delete(key);
			return undefined;
		}
		return hit.value;
	}

	set(key: string, value: V): void {
		if (this.map.size >= this.max) this.map.clear();
		this.map.set(key, { value, until: Date.now() + this.ttlMs });
	}

	delete(key: string): void {
		this.map.delete(key);
	}

	deleteWhere(test: (key: string, value: V) => boolean): void {
		for (const [key, entry] of this.map) if (test(key, entry.value)) this.map.delete(key);
	}
}

/** A session token's hash, to whose session it is and when that ends. A minute at most. */
export const appSessionCache = new TtlCache<{ did: string; expiresAt: number }>(60_000, 10_000);
