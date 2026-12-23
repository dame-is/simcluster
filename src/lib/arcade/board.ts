import type { Author, GameId, Score, TypingMode } from '#lib/data/types.ts';
import { MODES } from './modes.ts';

/**
 * A game's picture, drawn on a 120 by 120 square in one ink: `lines` are
 * stroked paths, `rings` stroked circles and `dots` filled ones. The
 * Arcade's front page draws it (GameArt.svelte), and so does the game's
 * share card (src/lib/og/scenes.ts).
 */
export type Art = {
	lines?: string[];
	rings?: [cx: number, cy: number, r: number][];
	dots?: [cx: number, cy: number, r: number][];
};

export type Game = {
	name: string;
	path:
		| '/arcade/circle'
		| '/arcade/reaction'
		| '/arcade/seconds'
		| '/arcade/numbers'
		| '/arcade/targets'
		| '/arcade/typing';
	about: string;
	better: 'higher' | 'lower';
	show: (value: number) => string;
	/** For a game with modes, the one that counts on the Arcade's front page and in its standings. */
	ranked?: TypingMode;
	art: Art;
};

export const GAMES: Record<GameId, Game> = {
	circle: {
		name: 'Perfect circle',
		path: '/arcade/circle',
		about: 'Draw a circle freehand. The rounder it is, the higher you score.',
		better: 'higher',
		show: (value) => `${value.toFixed(1)}%`,
		art: { lines: ['M60 14c27 1 45 20 46 45 1 28-20 47-46 47-27 0-46-20-46-46 0-25 17-44 42-46'] }
	},
	reaction: {
		name: 'Reaction time',
		path: '/arcade/reaction',
		about: 'Wait for the colour to change, then press as fast as you can. Five rounds, averaged.',
		better: 'lower',
		show: (value) => `${Math.round(value)} ms`,
		art: { rings: [[60, 60, 44]], lines: ['M60 30v30l20 12'] }
	},
	seconds: {
		name: 'Ten seconds',
		path: '/arcade/seconds',
		about: 'Start a clock you cannot see, and stop it when you think ten seconds are up.',
		better: 'lower',
		show: (value) =>
			value < 1000 ? `${Math.round(value)} ms off` : `${(value / 1000).toFixed(2)} s off`,
		art: {
			rings: [[60, 68, 40]],
			lines: ['M60 28V14', 'M48 14h24', 'M90 38l7-7', 'M60 68V44']
		}
	},
	numbers: {
		name: 'Number memory',
		path: '/arcade/numbers',
		about: 'A number shows for a moment. Type it back. Each one you get right is a digit longer.',
		better: 'higher',
		show: (value) => `${Math.round(value)} ${Math.round(value) === 1 ? 'digit' : 'digits'}`,
		art: {
			lines: ['M12 38h26v44H12Z', 'M47 38h26v44H47Z', 'M82 38h26v44H82Z', 'M88 94h14']
		}
	},
	targets: {
		name: 'Target practice',
		path: '/arcade/targets',
		about: 'Twenty targets, one after another. Hit each as fast as you can.',
		better: 'lower',
		show: (value) => `${Math.round(value)} ms`,
		art: {
			rings: [
				[60, 60, 44],
				[60, 60, 26]
			],
			dots: [[60, 60, 9]]
		}
	},
	typing: {
		name: 'Typing speed',
		path: '/arcade/typing',
		about:
			'Sentences against the clock, common words, a passage to finish, or a run that ends at your first mistake.',
		better: 'higher',
		show: (value) => `${Math.round(value)} wpm`,
		ranked: 'sentences',
		art: {
			lines: ['M10 34h100v52H10Z', 'M42 70h36'],
			dots: [
				[30, 52, 4],
				[45, 52, 4],
				[60, 52, 4],
				[75, 52, 4],
				[90, 52, 4]
			]
		}
	}
};

/** A score in the words of its game, or of the way it was played, when it is on that mode's own board. */
export const showScore = (game: GameId, value: number, mode?: TypingMode) =>
	(mode ? MODES[mode] : GAMES[game]).show(value);

/** The games, in the order the Arcade lists them. */
export const GAME_IDS = Object.keys(GAMES) as GameId[];

/** How far back "the last seven days" reaches, in milliseconds. */
export const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Each player's best among `scores`, best first; ties go to whoever got
 * there first. Every board counts this way, the ones for games made
 * elsewhere too (./elsewhere.ts).
 */
export function bests<T extends { value: number; at: number; by: Author }>(
	scores: Iterable<T>,
	better: 'higher' | 'lower'
): T[] {
	const beats = (a: T, b: T) => (better === 'higher' ? a.value > b.value : a.value < b.value);
	const best = new Map<string, T>();
	for (const score of scores) {
		const held = best.get(score.by.id);
		if (!held || beats(score, held)) best.set(score.by.id, score);
	}
	return [...best.values()].sort((a, b) => (beats(a, b) ? -1 : beats(b, a) ? 1 : a.at - b.at));
}

/**
 * Each player's best at a game, best first; ties go to whoever got there
 * first. Only scores made at `since` or later count. With no `mode`, a game
 * that has modes is counted by its `ranked` one alone, since some ways of
 * playing are quicker than others.
 */
export function leaderboard(
	scores: readonly Score[],
	game: GameId,
	limit = 10,
	since = 0,
	mode?: TypingMode
): Score[] {
	const way = mode ?? GAMES[game].ranked;
	const counted = scores.filter(
		(score) => score.game === game && score.at >= since && (!way || score.mode === way)
	);
	return bests(counted, GAMES[game].better).slice(0, limit);
}

/** One player's best at a game, counted as a board counts it. */
export function bestFor(
	scores: readonly Score[],
	game: GameId,
	player: string | undefined,
	mode?: TypingMode
): Score | null {
	if (!player) return null;
	return (
		leaderboard(
			scores.filter((score) => score.by.id === player),
			game,
			1,
			0,
			mode
		)[0] ?? null
	);
}

export type Standing = {
	by: Author;
	/** How many boards they are first, second and third on. */
	medals: [first: number, second: number, third: number];
	/** How many of the games they have a score in. */
	played: number;
};

/**
 * One board of a game made elsewhere (boardsOf in ./elsewhere.ts), as the
 * standings count it. A game with two boards is still one game played.
 */
export type OtherBoard = {
	game: string;
	better: 'higher' | 'lower';
	scores: readonly { value: number; at: number; by: Author }[];
};

/**
 * The Arcade's table: players ranked by firsts, then seconds, then thirds,
 * then by how many games they have played. Everyone with a score is in it,
 * medals or not. `others` are the boards of the games made elsewhere, which
 * count as the ones here do.
 */
export function standings(
	scores: readonly Score[],
	since = 0,
	limit = 10,
	others: readonly OtherBoard[] = []
): Standing[] {
	const boards: { game: string; players: Author[] }[] = [
		...GAME_IDS.map((game) => ({
			game,
			players: leaderboard(scores, game, Infinity, since).map(({ by }) => by)
		})),
		...others.map(({ game, better, scores }) => ({
			game,
			players: bests(
				scores.filter(({ at }) => at >= since),
				better
			).map(({ by }) => by)
		}))
	];
	const table = new Map<string, Omit<Standing, 'played'> & { games: Set<string> }>();
	for (const { game, players } of boards) {
		players.forEach((by, place) => {
			let row = table.get(by.id);
			if (!row) {
				row = { by, medals: [0, 0, 0], games: new Set() };
				table.set(by.id, row);
			}
			row.games.add(game);
			if (place < 3) row.medals[place]++;
		});
	}
	return [...table.values()]
		.map(({ by, medals, games }): Standing => ({ by, medals, played: games.size }))
		.sort(
			(a, b) =>
				b.medals[0] - a.medals[0] ||
				b.medals[1] - a.medals[1] ||
				b.medals[2] - a.medals[2] ||
				b.played - a.played ||
				a.by.name.localeCompare(b.by.name) ||
				(a.by.id < b.by.id ? -1 : a.by.id > b.by.id ? 1 : 0)
		)
		.slice(0, limit);
}
