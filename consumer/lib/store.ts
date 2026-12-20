/**
 * Supabase's Data API (PostgREST), with nothing but fetch: calls to the
 * simcluster schema's functions and reads of its tables, as the service
 * role. The schema has to be in the project's exposed schemas
 * (consumer/README.md, "Setting up Supabase").
 */

export class StoreError extends Error {
	status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

export type StoreOptions = {
	restUrl: string;
	key: string;
	schema: string;
	timeoutMs?: number;
};

export class Store {
	#options: StoreOptions;

	constructor(options: StoreOptions) {
		this.#options = options;
	}

	#headers(write: boolean): Record<string, string> {
		const { key, schema } = this.#options;
		const headers: Record<string, string> = {
			apikey: key,
			'Accept-Profile': schema,
			Accept: 'application/json'
		};
		// A legacy service role key is a JWT and goes in Authorization too. A
		// secret key (sb_secret_…) is not a JWT: the apikey header alone carries it.
		if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
		if (write) {
			headers['Content-Profile'] = schema;
			headers['Content-Type'] = 'application/json';
		}
		return headers;
	}

	async #send(path: string, init: RequestInit): Promise<unknown> {
		const res = await fetch(`${this.#options.restUrl}/${path}`, {
			...init,
			signal: AbortSignal.timeout(this.#options.timeoutMs ?? 60_000)
		});
		const text = await res.text();
		if (!res.ok) {
			throw new StoreError(
				`${init.method ?? 'GET'} ${path.split('?')[0]}: ${res.status} ${text.slice(0, 500)}`,
				res.status
			);
		}
		return text ? JSON.parse(text) : null;
	}

	/** Call one of the schema's functions with named arguments. */
	rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
		return this.#send(`rpc/${fn}`, {
			method: 'POST',
			headers: this.#headers(true),
			body: JSON.stringify(args)
		}) as Promise<T>;
	}

	/** Read rows: `path` is a table and a PostgREST query, as `accounts?select=did`. */
	async select<T = Record<string, unknown>>(path: string): Promise<T[]> {
		return ((await this.#send(path, { method: 'GET', headers: this.#headers(false) })) ??
			[]) as T[];
	}

	/** Every row, a page at a time (the API returns at most 1000 at once). */
	async selectAll<T = Record<string, unknown>>(path: string, page = 1000): Promise<T[]> {
		const out: T[] = [];
		for (let offset = 0; ; offset += page) {
			const sep = path.includes('?') ? '&' : '?';
			const rows = await this.select<T>(`${path}${sep}limit=${page}&offset=${offset}`);
			out.push(...rows);
			if (rows.length < page) return out;
		}
	}
}

/** Try `fn` until it works, waiting longer each time, up to `tries` times. */
export async function retry<T>(
	fn: () => Promise<T>,
	opts: { tries?: number; onError?: (e: unknown, attempt: number) => void; maxWaitMs?: number } = {}
): Promise<T> {
	const tries = opts.tries ?? 6;
	for (let attempt = 1; ; attempt++) {
		try {
			return await fn();
		} catch (e) {
			// A request the API refuses outright won't work by trying again.
			if (
				e instanceof StoreError &&
				e.status >= 400 &&
				e.status < 500 &&
				e.status !== 408 &&
				e.status !== 429
			) {
				throw e;
			}
			if (attempt >= tries) throw e;
			opts.onError?.(e, attempt);
			const wait = Math.min(opts.maxWaitMs ?? 30_000, 500 * 2 ** attempt) + Math.random() * 250;
			await new Promise((r) => setTimeout(r, wait));
		}
	}
}
