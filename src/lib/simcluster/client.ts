/**
 * Reading what the consumer (consumer/, docs/consumer.md) keeps in the
 * `simcluster` schema of the site's Supabase project. Read only: nothing
 * here writes, and the key it sends is the project's publishable key, which
 * can read the schema and nothing else of note.
 *
 * Every request goes to Supabase's REST API (PostgREST) with the key in
 * `apikey` and the schema named in `Accept-Profile`. The one POST is the
 * pulse, `rpc/pulse`, a function that only reads; a call names the schema
 * in `Content-Profile` instead. A read is checked
 * before anything uses it: the HTTP status, that the body is a list of
 * rows, and each column against `SCHEMA` below, so a column renamed or
 * retyped on the server shows up as a clear error here rather than as a
 * blank map. Supabase returns at most 1,000 rows a request, so a longer
 * read goes in pages, by `limit` and `offset`, and needs an order that
 * keeps the pages from overlapping.
 *
 * Pure apart from `fetch`, which can be handed in, so it can be tested
 * without the network.
 */

/**
 * The project and key a build was given (PUBLIC_SUPABASE_URL and
 * PUBLIC_SUPABASE_PUBLISHABLE_KEY, read in vite.config.ts, which stops the
 * build on a secret key), as Crossings reads them. Without them, the
 * cluster's own project.
 */
const BUILT = typeof __SUPABASE__ === 'undefined' ? null : __SUPABASE__;

/** The project's REST endpoint. */
export const REST_URL = `${BUILT?.url ?? 'https://zdzjtziydmwkxbzlkwxv.supabase.co'}/rest/v1`;

/**
 * The project's publishable key. It is public by design: it identifies the
 * project to Supabase, and row-level security decides what it may read.
 * The consumer writes with the service role key, which the site never has.
 */
export const PUBLISHABLE_KEY = BUILT?.key ?? 'sb_publishable_pPelLpQDK2XWc9HuxjUOmQ_RlPfGcx_';

const PROFILE = 'simcluster';

/** The most rows Supabase returns for one request, and so the longest page. */
export const PAGE_ROWS = 1000;

/** How a column is checked, and what it becomes. */
type ColumnType =
	/** Text. */
	| 'text'
	/** Text or null. */
	| 'text?'
	/** A whole number. */
	| 'int'
	| 'bool'
	/** A day, as YYYY-MM-DD. Kept as that text. */
	| 'date'
	/** A moment (timestamptz), as milliseconds since 1970. */
	| 'time';

type ValueOf<C extends ColumnType> = C extends 'text' | 'date'
	? string
	: C extends 'text?'
		? string | null
		: C extends 'int' | 'time'
			? number
			: C extends 'bool'
				? boolean
				: never;

/**
 * The relations the site reads, and the columns it reads from each. This is
 * a description of the consumer's schema (consumer/sql/001_simcluster.sql)
 * from the site's side: a relation or column missing here can't be asked
 * for, and one whose type changes fails the check with its name.
 */
export const SCHEMA = {
	/** `daily_flows` summed to communities: A1 and A2 count as A. `outside` is an account the consumer doesn't follow, `?` a member not on the saved graph. */
	daily_community_flows: {
		day: 'date',
		kind: 'text',
		from_community: 'text',
		to_community: 'text',
		n: 'int'
	},
	/** `daily_flows` for the whole cluster: inside it, and with accounts outside. */
	daily_cluster_flows: {
		day: 'date',
		kind: 'text',
		inside: 'bool',
		n: 'int'
	},
	/** Every five minutes: how many members made any record in the 30 minutes up to `at`, of how many. No sample is taken across an outage. */
	activity: {
		at: 'time',
		active: 'int',
		members: 'int'
	},
	/** Stretches the consumer's stream could not replay. */
	outages: {
		started: 'time',
		ended: 'time',
		note: 'text?'
	},
	/**
	 * Interactions between tracked accounts, one row per account touched: the
	 * last 7 days (follows and blocks for longer). It names accounts, so the
	 * Map asks it only for the kinds it shows, never for blocks
	 * (src/lib/map/stored.ts).
	 */
	flows: {
		id: 'int',
		at: 'time',
		actor: 'text',
		subject: 'text',
		kind: 'text'
	}
} as const satisfies Record<string, Record<string, ColumnType>>;

export type Relation = keyof typeof SCHEMA;
export type Column<R extends Relation> = keyof (typeof SCHEMA)[R] & string;
/** One row of a relation, with the columns asked for. */
export type Row<R extends Relation, C extends Column<R> = Column<R>> = {
	[K in C]: ValueOf<(typeof SCHEMA)[R][K] & ColumnType>;
};

/** What went wrong with a read. */
export type ReadProblem =
	/** The request never got an answer: offline, blocked, or the server unreachable. */
	| 'unreachable'
	/** The server answered with an error. */
	| 'refused'
	/** The answer wasn't the rows asked for. */
	| 'shape'
	/** There were more rows than the caller allowed for. */
	| 'too-many';

export class ReadError extends Error {
	override name = 'ReadError';

	constructor(
		readonly problem: ReadProblem,
		/** The relation or function read. */
		readonly what: string,
		message: string,
		/** The HTTP status, where the server answered. */
		readonly status?: number
	) {
		super(message);
	}
}

/**
 * A condition on a column, in PostgREST's words: `['day', 'eq.2026-12-18']`,
 * `['at', 'gte.2026-12-19T06:00:00Z']`, `['kind', 'in.(like,reply)']`. The
 * same column can be named twice, for a range.
 */
export type Filter<R extends Relation> = readonly [column: Column<R>, condition: string];

export type ReadOptions = {
	/** The fetch to use; the browser's by default. */
	fetch?: typeof fetch;
	signal?: AbortSignal;
	/** Rows per request, at most `PAGE_ROWS`. */
	page?: number;
	/** Fail rather than read more than this many rows, so a filter wider than meant doesn't read a whole table. */
	most?: number;
};

export type Query<R extends Relation, C extends Column<R>> = {
	select: readonly C[];
	where?: readonly Filter<R>[];
	/**
	 * Columns to sort by, each optionally `.desc`. Paging needs an order
	 * that puts every row in one place, so give enough columns to tell any
	 * two rows apart.
	 */
	order: readonly (C | `${C}.desc`)[];
};

/** The headers every read sends. */
export function readHeaders(): Record<string, string> {
	return { apikey: PUBLISHABLE_KEY, 'Accept-Profile': PROFILE, Accept: 'application/json' };
}

/** The address of one page of a read. */
export function readAddress<R extends Relation, C extends Column<R>>(
	relation: R,
	query: Query<R, C>,
	offset: number,
	limit: number
): string {
	const params = new URLSearchParams();
	params.set('select', query.select.join(','));
	for (const [column, condition] of query.where ?? []) params.append(column, condition);
	params.set('order', query.order.join(','));
	params.set('limit', String(limit));
	if (offset) params.set('offset', String(offset));
	return `${REST_URL}/${relation}?${params}`;
}

/**
 * Every row of a relation that the query matches, checked, in its order.
 * Throws a `ReadError` that says what failed; an aborted read throws the
 * abort as it came.
 */
export async function readRows<R extends Relation, C extends Column<R>>(
	relation: R,
	query: Query<R, C>,
	options: ReadOptions = {}
): Promise<Row<R, C>[]> {
	const limit = Math.max(1, Math.min(PAGE_ROWS, Math.floor(options.page ?? PAGE_ROWS)));
	const most = options.most ?? Infinity;
	const columns = SCHEMA[relation] as Record<string, ColumnType>;
	for (const column of query.select)
		if (!(column in columns))
			throw new ReadError('shape', relation, `${relation} has no ${column}`);

	const rows: Row<R, C>[] = [];
	for (;;) {
		const body = await getJson(
			relation,
			readAddress(relation, query, rows.length, limit),
			{ headers: readHeaders(), signal: options.signal },
			options.fetch
		);
		if (!Array.isArray(body))
			throw new ReadError('shape', relation, `${relation} came back as something other than rows.`);
		if (body.length > limit)
			throw new ReadError(
				'shape',
				relation,
				`${relation} sent ${body.length} rows when ${limit} were asked for.`
			);
		const before = rows.length;
		body.forEach((raw, i) => rows.push(checkRow(relation, columns, query.select, raw, before + i)));
		if (rows.length > most)
			throw new ReadError(
				'too-many',
				relation,
				`${relation} has more than ${most.toLocaleString('en-US')} rows for this; read a narrower stretch.`
			);
		// A short page is the last. (A page as long as asked may be followed by nothing: one more request finds out.)
		if (body.length < limit) return rows;
	}
}

/** The window the pulse counts over, in minutes. */
export const PULSE_MINUTES = 30;
/**
 * How often the pulse is asked again while something shows it: the Map's
 * live layer while it is open and in view, and a menu of who is around
 * while it is open (pulse.svelte.ts).
 */
export const PULSE_EVERY_MS = 60_000;

/**
 * What `simcluster.pulse()` answers: how many members made a record in the
 * last `minutes`, overall and by community.
 */
export type Pulse = {
	/** When the database worked it out, in milliseconds. */
	at: number;
	minutes: number;
	active: number;
	members: number;
	/** False when the consumer's heartbeat is more than three minutes old, so the count may be behind. */
	fresh: boolean;
	/** Active members by community (A, B, C), and `?` for members not on the saved graph. */
	communities: Record<string, number>;
};

/** The headers a function call sends. */
export function callHeaders(): Record<string, string> {
	return {
		apikey: PUBLISHABLE_KEY,
		'Content-Profile': PROFILE,
		'Content-Type': 'application/json',
		Accept: 'application/json'
	};
}

/**
 * How many members are active now, from `rpc/pulse`. It is a POST, since
 * the answer changes with every call. It asks for no sample of who is
 * active, so the answer names no account.
 */
export async function readPulse(
	minutes = PULSE_MINUTES,
	options: Pick<ReadOptions, 'fetch' | 'signal'> = {}
): Promise<Pulse> {
	const body = await getJson(
		'the pulse',
		`${REST_URL}/rpc/pulse`,
		{
			method: 'POST',
			headers: callHeaders(),
			body: JSON.stringify({ p_minutes: minutes, p_sample: 0 }),
			signal: options.signal
		},
		options.fetch
	);
	return checkPulse(body);
}

/** The pulse's answer checked, field by field. */
export function checkPulse(body: unknown): Pulse {
	const fail = (message: string) => new ReadError('shape', 'the pulse', `The pulse ${message}.`);
	if (!body || typeof body !== 'object' || Array.isArray(body))
		throw fail('came back as something other than an object');
	const raw = body as Record<string, unknown>;
	const field = <T>(name: string, type: ColumnType): T => {
		const value = readValue(type, raw[name]);
		if (value === undefined)
			throw fail(`has ${name} as ${describe(raw[name])}, not ${EXPECTED[type]}`);
		return value as T;
	};
	const groups = raw.communities;
	if (!groups || typeof groups !== 'object' || Array.isArray(groups))
		throw fail(`has communities as ${describe(groups)}, not an object`);
	const communities: Record<string, number> = {};
	for (const [name, n] of Object.entries(groups)) {
		if (!Number.isSafeInteger(n) || (n as number) < 0)
			throw fail(`has community ${name} as ${describe(n)}, not a whole number`);
		communities[name] = n as number;
	}
	return {
		at: field<number>('at', 'time'),
		minutes: field<number>('minutes', 'int'),
		active: field<number>('active', 'int'),
		members: field<number>('members', 'int'),
		fresh: field<boolean>('fresh', 'bool'),
		communities
	};
}

/** Longer than this and a request is given up, so one that never answers can't stop the asking. */
const TIMEOUT_MS = 20_000;

/** The time limit, joined with the caller's own signal where there is one. */
function limited(signal: AbortSignal | null | undefined): AbortSignal {
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	if (!signal) return timeout;
	// Browsers from before 2024 lack AbortSignal.any: there the caller's signal goes alone, since
	// without it a read let go of would still write its answer.
	return 'any' in AbortSignal ? AbortSignal.any([signal, timeout]) : signal;
}

/** One request whose answer is JSON, with every way it can fail said in words. */
export async function getJson(
	what: string,
	url: string,
	init: RequestInit,
	fetcher: typeof fetch = fetch
): Promise<unknown> {
	let res: Response;
	try {
		res = await fetcher(url, { ...init, signal: limited(init.signal) });
	} catch (e) {
		if (isAbort(e)) throw e;
		throw new ReadError(
			'unreachable',
			what,
			`Couldn’t reach the cluster’s database to read ${what}. Check the connection and try again.`
		);
	}
	let text: string;
	try {
		text = await res.text();
	} catch (e) {
		if (isAbort(e)) throw e;
		throw new ReadError('unreachable', what, `The answer for ${what} was cut off.`, res.status);
	}
	let body: unknown;
	let parsed = true;
	try {
		body = text ? JSON.parse(text) : null;
	} catch {
		parsed = false;
	}
	if (!res.ok) {
		const detail = parsed ? errorDetail(body) : '';
		throw new ReadError(
			'refused',
			what,
			`The cluster’s database wouldn’t give ${what} (${res.status}${detail ? `: ${detail}` : ''}).`,
			res.status
		);
	}
	if (!parsed)
		throw new ReadError('shape', what, `The answer for ${what} wasn’t JSON.`, res.status);
	return body;
}

/** PostgREST's error, `{ code, message, hint }`, in a line. */
function errorDetail(body: unknown): string {
	if (!body || typeof body !== 'object') return '';
	const { code, message, hint } = body as Record<string, unknown>;
	return [typeof message === 'string' ? message : '', typeof code === 'string' ? code : '']
		.filter(Boolean)
		.join(', ')
		.concat(typeof hint === 'string' && hint ? `. ${hint}` : '');
}

const isAbort = (e: unknown) =>
	!!e && typeof e === 'object' && (e as { name?: unknown }).name === 'AbortError';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** What a value is, for an error. */
function describe(value: unknown): string {
	if (value === null) return 'null';
	if (value === undefined) return 'missing';
	if (typeof value === 'string') return `"${value.length > 40 ? `${value.slice(0, 40)}…` : value}"`;
	if (Array.isArray(value)) return 'a list';
	return typeof value === 'object' ? 'an object' : String(value);
}

const EXPECTED: Record<ColumnType, string> = {
	text: 'text',
	'text?': 'text or null',
	int: 'a whole number',
	bool: 'true or false',
	date: 'a day (YYYY-MM-DD)',
	time: 'a time'
};

/** A column's value checked, and turned into what the site uses; `undefined` if it isn't that. */
export function readValue(type: ColumnType, value: unknown): unknown {
	switch (type) {
		case 'text':
			return typeof value === 'string' ? value : undefined;
		case 'text?':
			return value === null || typeof value === 'string' ? value : undefined;
		case 'int':
			return Number.isSafeInteger(value) ? value : undefined;
		case 'bool':
			return typeof value === 'boolean' ? value : undefined;
		case 'date':
			return typeof value === 'string' && DAY.test(value) && Number.isFinite(Date.parse(value))
				? value
				: undefined;
		case 'time': {
			if (typeof value !== 'string') return undefined;
			const ms = Date.parse(value);
			return Number.isFinite(ms) ? ms : undefined;
		}
	}
}

function checkRow<R extends Relation, C extends Column<R>>(
	relation: R,
	columns: Record<string, ColumnType>,
	select: readonly C[],
	raw: unknown,
	at: number
): Row<R, C> {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw))
		throw new ReadError('shape', relation, `${relation}, row ${at + 1}: not a row.`);
	const row: Record<string, unknown> = {};
	for (const column of select) {
		const type = columns[column];
		const value = (raw as Record<string, unknown>)[column];
		const read = readValue(type, value);
		if (read === undefined)
			throw new ReadError(
				'shape',
				relation,
				`${relation}, row ${at + 1}: ${column} is ${describe(value)}, not ${EXPECTED[type]}.`
			);
		row[column] = read;
	}
	return row as Row<R, C>;
}
