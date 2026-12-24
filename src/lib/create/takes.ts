/**
 * Where a voice's take is kept: the sound someone sang or said into the
 * music board in the Create room, one pass of the loop long. It stays in the
 * browser it was recorded in, in the browser's own database, and goes
 * nowhere else: a take is never in a link, in the rooms space or on a
 * server. The tape keeps only the take's id and its outline (./tape.ts).
 *
 * It needs a browser's database, so it is not tested by itself. Whatever
 * goes wrong (a private window with no database, no room left), the take is
 * still in memory until the page is left, and these just answer no.
 */

const NAME = 'simcluster-create';
const STORE = 'takes';

/** The longest take kept, in seconds: four bars at the slowest tempo, and a little. */
const LONGEST = 20;

export type Take = { rate: number; samples: Float32Array };

function open(): Promise<IDBDatabase | null> {
	return new Promise((resolve) => {
		if (typeof indexedDB === 'undefined') return resolve(null);
		try {
			const request = indexedDB.open(NAME, 1);
			request.onupgradeneeded = () => request.result.createObjectStore(STORE);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => resolve(null);
			request.onblocked = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
}

/** Run one request against the takes and answer with what it gives, or null if it fails. */
async function ask<T>(
	mode: IDBTransactionMode,
	request: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
	const db = await open();
	if (!db) return null;
	return new Promise((resolve) => {
		try {
			const made = request(db.transaction(STORE, mode).objectStore(STORE));
			made.onsuccess = () => resolve(made.result);
			made.onerror = () => resolve(null);
		} catch {
			resolve(null);
		} finally {
			db.close();
		}
	});
}

/** Keep a take. Answers whether it was kept. */
export async function keepTake(id: string, take: Take): Promise<boolean> {
	return (await ask('readwrite', (store) => store.put(take, id))) !== null;
}

/** A take that was kept, if it is still there and is what a take should be. */
export async function takeOf(id: string): Promise<Take | null> {
	const kept = await ask<unknown>('readonly', (store) => store.get(id));
	if (typeof kept !== 'object' || kept === null) return null;
	const { rate, samples } = kept as Partial<Take>;
	if (typeof rate !== 'number' || !(rate >= 8000 && rate <= 192000)) return null;
	if (!(samples instanceof Float32Array) || !samples.length) return null;
	if (samples.length > rate * LONGEST) return null;
	return { rate, samples };
}

/** Let go of every take but the ones still on a tape. */
export async function dropTakesBut(wanted: ReadonlySet<string>): Promise<void> {
	const ids = await ask('readonly', (store) => store.getAllKeys());
	for (const id of ids ?? []) {
		if (typeof id === 'string' && !wanted.has(id)) {
			await ask('readwrite', (store) => store.delete(id));
		}
	}
}
