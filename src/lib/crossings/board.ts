/**
 * The Crossings board: what the consumer has counted so far, as one public
 * summary (simcluster.crossings_board in consumer/sql/003_crossings.sql). It
 * holds team totals only. No account is named in it, so a visitor who isn't
 * signed in can read it too.
 *
 * Pure apart from `readBoard`, which asks Supabase for it, and
 * `boardReader`, which asks through that.
 */

import { isObject } from '#lib/data/json.ts';

export const TEAMS = ['A', 'B', 'C'] as const;
export type Team = (typeof TEAMS)[number];

export const BORDERS = ['AB', 'AC', 'BC'] as const;
export type Border = (typeof BORDERS)[number];

export type PerTeam = Record<Team, number>;

export type Bridge = {
	border: Border;
	/** Planks: two for each pair who weren't mutuals when the season began, one for each who were. */
	planks: number;
	/** Pairs of accounts who have crossed this border. Each pair counts once a season. */
	pairs: number;
	/** How many of those pairs weren't mutuals when the season began. */
	fresh: number;
	/** The planks the bridge needs, when a target has been set. */
	target: number | null;
	/** Planks added each week of the season, from the first. */
	weeks: number[];
};

export type SeasonState = 'upcoming' | 'on' | 'over';

export type SeasonName = { id: string; name: string; startsAt: number; endsAt: number };

export type Season = SeasonName & {
	state: SeasonState;
	/** The week it is now, from 1; 0 before it begins, the last week once it is over. */
	week: number;
	weeks: number;
	/** When the consumer last counted, or null before it has. */
	through: number | null;
	/** Accounts on each team, leaving out anyone who has opted out. */
	teams: PerTeam;
	bridges: Bridge[];
	/** For each week so far, how many on each team made at least one crossing. */
	turnout: { week: number; crossed: PerTeam }[];
};

export type Board = {
	at: number;
	/** Whether the consumer has checked in during the last few minutes. */
	fresh: boolean;
	seasons: SeasonName[];
	/** The season shown: the one on now, else the next, else the last. Null when there is none yet. */
	season: Season | null;
};

const count = (value: unknown): number | null =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;

const time = (value: unknown): number | null => {
	if (typeof value !== 'string') return null;
	const at = Date.parse(value);
	return Number.isNaN(at) ? null : at;
};

function perTeam(raw: unknown): PerTeam | null {
	if (!isObject(raw)) return null;
	const out = {} as PerTeam;
	for (const team of TEAMS) {
		const n = count(raw[team]);
		if (n === null) return null;
		out[team] = n;
	}
	return out;
}

function seasonName(raw: unknown): SeasonName | null {
	if (!isObject(raw)) return null;
	const startsAt = time(raw.starts_at);
	const endsAt = time(raw.ends_at);
	if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
	if (startsAt === null || endsAt === null) return null;
	return { id: raw.id, name: raw.name, startsAt, endsAt };
}

function bridge(raw: unknown): Bridge | null {
	if (!isObject(raw)) return null;
	const border = BORDERS.find((b) => b === raw.border);
	const planks = count(raw.planks);
	const pairs = count(raw.pairs);
	const fresh = count(raw.fresh);
	// A target that isn't a positive number is no target.
	const target = count(raw.target) || null;
	if (!border || planks === null || pairs === null || fresh === null) return null;
	const weeks = Array.isArray(raw.weeks) ? raw.weeks.map(count) : null;
	if (!weeks || weeks.some((n) => n === null)) return null;
	return { border, planks, pairs, fresh, target, weeks: weeks as number[] };
}

function season(raw: unknown): Season | null {
	const name = seasonName(raw);
	if (!name || !isObject(raw)) return null;
	const state = (['upcoming', 'on', 'over'] as const).find((s) => s === raw.state);
	const week = count(raw.week);
	const weeks = count(raw.weeks);
	const teams = perTeam(raw.teams);
	if (!state || week === null || !weeks || !teams) return null;
	const through = raw.through === null ? null : time(raw.through);
	if (raw.through !== null && through === null) return null;
	if (!Array.isArray(raw.bridges) || !Array.isArray(raw.turnout)) return null;
	const bridges = raw.bridges.map(bridge);
	if (bridges.some((b) => !b)) return null;
	const turnout = raw.turnout.map((t) => {
		if (!isObject(t)) return null;
		const at = count(t.week);
		const crossed = perTeam(t.crossed);
		return at && crossed ? { week: at, crossed } : null;
	});
	if (turnout.some((t) => !t)) return null;
	return {
		...name,
		state,
		week,
		weeks,
		through,
		teams,
		bridges: bridges as Bridge[],
		turnout: turnout as Season['turnout']
	};
}

/** The board as Supabase sent it, checked; null when it isn't the shape this page knows. */
export function parseBoard(raw: unknown): Board | null {
	if (!isObject(raw)) return null;
	const at = time(raw.at);
	if (at === null || typeof raw.fresh !== 'boolean' || !Array.isArray(raw.seasons)) return null;
	const seasons = raw.seasons.map(seasonName);
	if (seasons.some((s) => !s)) return null;
	const shown = raw.season === null ? null : season(raw.season);
	if (raw.season !== null && !shown) return null;
	return { at, fresh: raw.fresh, seasons: seasons as SeasonName[], season: shown };
}

export type Connection = { url: string; key: string };

export class BoardError extends Error {
	constructor(
		message: string,
		readonly status: number | null = null
	) {
		super(message);
	}
}

/** Longer than this and a read is given up, so one that never answers can't keep the page waiting. */
const TIMEOUT_MS = 20_000;

/**
 * Ask Supabase for the board: a call to the public function, with the key
 * anyone may hold. A season can be named; otherwise the board picks one.
 */
export async function readBoard(
	connection: Connection,
	seasonId: string | null = null,
	get: typeof fetch = fetch
): Promise<Board> {
	let res: Response;
	try {
		res = await get(`${connection.url}/rest/v1/rpc/crossings_board`, {
			method: 'POST',
			headers: {
				apikey: connection.key,
				'Content-Type': 'application/json',
				'Content-Profile': 'simcluster',
				'Accept-Profile': 'simcluster'
			},
			body: JSON.stringify(seasonId ? { p_season: seasonId } : {}),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch {
		throw new BoardError('The board could not be reached.');
	}
	if (!res.ok) throw new BoardError(`The board answered ${res.status}.`, res.status);
	const board = parseBoard(await res.json().catch(() => null));
	if (!board) throw new BoardError('The board sent something this page does not understand.');
	return board;
}

/**
 * A read to call as often as wanted. A board that comes after a newer one is
 * dropped, and only the latest call can fail.
 */
export function boardReader(
	connection: Connection,
	show: (board: Board) => void,
	fail: (error: unknown) => void,
	get: typeof fetch = fetch
): () => Promise<void> {
	let latest = 0;
	let shown = 0;
	return async () => {
		const mine = ++latest;
		try {
			const board = await readBoard(connection, null, get);
			if (mine < shown) return;
			shown = mine;
			show(board);
		} catch (error) {
			if (mine === latest) fail(error);
		}
	};
}

/** The share of a team that made at least one crossing in a week, from 0 to 1. */
export const share = (crossed: number, of: number) => (of > 0 ? Math.min(1, crossed / of) : 0);

/**
 * The team or teams with the highest turnout in a week. Ties share it; a week
 * where nobody crossed has no leader.
 */
export function leaders(crossed: PerTeam, teams: PerTeam): Team[] {
	const shares = TEAMS.map((team) => share(crossed[team], teams[team]));
	const best = Math.max(...shares);
	if (best <= 0) return [];
	return TEAMS.filter((_, i) => Math.abs(shares[i] - best) < 1e-9);
}

export const sidesOf = (border: Border): [Team, Team] => [border[0] as Team, border[1] as Team];
