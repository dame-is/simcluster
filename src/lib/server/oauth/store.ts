/**
 * The database the backend keeps sessions in, through PostgREST: plain
 * fetch, no client library. Server only.
 *
 * PostgREST serves only the schemas the Supabase project exposes. The
 * sessions' schema (simcluster_oauth by default) has to be added under
 * Settings, Data API, Exposed schemas, or every query here answers 404
 * while the code looks right (docs/backend-oauth.md).
 *
 * `Accept-Profile` picks the schema for reads and `Content-Profile` for
 * writes. They are not interchangeable: the wrong one falls back to
 * `public` without a word.
 */

import { requireConfig } from './env.ts';

export type Row = Record<string, unknown>;

/** Equality filters. Every query the backend makes is `column = value`. */
export type Where = Record<string, string>;

/** The tables, named once so a typo fails to compile instead of answering 404. */
export const TABLE = {
	oauthSessions: 'oauth_sessions',
	oauthState: 'oauth_state',
	appSessions: 'app_sessions'
} as const;

export class StoreError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly detail: string
	) {
		super(message);
		this.name = 'StoreError';
	}
}

export class Store {
	constructor(
		private readonly base: string,
		private readonly key: string,
		private readonly schema: string,
		private readonly fetcher: typeof fetch = fetch
	) {}

	private headers(kind: 'read' | 'write', extra?: Record<string, string>) {
		return {
			apikey: this.key,
			authorization: `Bearer ${this.key}`,
			[kind === 'read' ? 'accept-profile' : 'content-profile']: this.schema,
			'content-type': 'application/json',
			...extra
		};
	}

	url(table: string, where?: Where, columns?: string): string {
		const url = new URL(`${this.base}/rest/v1/${table}`);
		if (columns) url.searchParams.set('select', columns);
		// Unquoted on purpose. PostgREST takes everything after `eq.` as the
		// value, quotes and all, so `eq."x"` looks for a value with quotes in it
		// and matches nothing. A DID's colons are fine here as written.
		for (const [column, value] of Object.entries(where ?? {})) {
			url.searchParams.set(column, `eq.${value}`);
		}
		return url.toString();
	}

	private async request(url: string, init: RequestInit): Promise<Response> {
		const res = await this.fetcher(url, init);
		if (!res.ok) {
			const detail = await res.text().catch(() => '');
			// Never the row: these tables hold sealed tokens.
			throw new StoreError(
				`PostgREST ${init.method ?? 'GET'} ${new URL(url).pathname}: ${res.status}`,
				res.status,
				detail.slice(0, 300)
			);
		}
		return res;
	}

	async select(table: string, where: Where, columns = '*'): Promise<Row[]> {
		const res = await this.request(this.url(table, where, columns), {
			method: 'GET',
			headers: this.headers('read')
		});
		return (await res.json()) as Row[];
	}

	async selectOne(table: string, where: Where, columns = '*'): Promise<Row | null> {
		return (await this.select(table, where, columns))[0] ?? null;
	}

	/** Insert, or update the row that collides on `onConflict` (columns, comma separated). */
	async upsert(table: string, row: Row, onConflict: string): Promise<void> {
		const url = new URL(`${this.base}/rest/v1/${table}`);
		url.searchParams.set('on_conflict', onConflict);
		await this.request(url.toString(), {
			method: 'POST',
			headers: this.headers('write', { prefer: 'resolution=merge-duplicates,return=minimal' }),
			body: JSON.stringify(row)
		});
	}

	/** Insert, failing if the key is taken. */
	async insert(table: string, row: Row): Promise<void> {
		await this.request(this.url(table), {
			method: 'POST',
			headers: this.headers('write', { prefer: 'return=minimal' }),
			body: JSON.stringify(row)
		});
	}

	async update(table: string, where: Where, patch: Row): Promise<void> {
		await this.request(this.url(table, where), {
			method: 'PATCH',
			headers: this.headers('write', { prefer: 'return=minimal' }),
			body: JSON.stringify(patch)
		});
	}

	async remove(table: string, where: Where): Promise<void> {
		await this.request(this.url(table, where), {
			method: 'DELETE',
			headers: this.headers('write', { prefer: 'return=minimal' })
		});
	}

	/** Call one of the schema's functions (the lock and the rate limit). */
	async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
		const res = await this.request(`${this.base}/rest/v1/rpc/${fn}`, {
			method: 'POST',
			headers: this.headers('write'),
			body: JSON.stringify(args)
		});
		const text = await res.text();
		return (text ? JSON.parse(text) : null) as T;
	}
}

let cached: { store: Store; from: string } | null = null;

export function getStore(): Store {
	const config = requireConfig();
	const from = `${config.dbUrl}|${config.dbSchema}|${config.dbServiceKey}`;
	if (cached?.from !== from) {
		cached = { store: new Store(config.dbUrl, config.dbServiceKey, config.dbSchema), from };
	}
	return cached.store;
}
