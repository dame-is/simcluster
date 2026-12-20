import type { GameId, Score } from '#lib/data/types.ts';

/** What a game's number means, and which way is better. */
export const GAMES: Record<
	GameId,
	{
		name: string;
		path: '/arcade/circle' | '/arcade/reaction';
		about: string;
		better: 'higher' | 'lower';
		show: (value: number) => string;
	}
> = {
	circle: {
		name: 'Perfect circle',
		path: '/arcade/circle',
		about: 'Draw a circle freehand. The rounder it is, the higher you score.',
		better: 'higher',
		show: (value) => `${value.toFixed(1)}%`
	},
	reaction: {
		name: 'Reaction time',
		path: '/arcade/reaction',
		about: 'Wait for the colour to change, then press as fast as you can. Five rounds, averaged.',
		better: 'lower',
		show: (value) => `${Math.round(value)} ms`
	}
};

const beats = (game: GameId, a: number, b: number) =>
	GAMES[game].better === 'higher' ? a > b : a < b;

/** Each player's best at a game, best first; ties go to whoever got there first. */
export function leaderboard(scores: readonly Score[], game: GameId, limit = 10): Score[] {
	const best = new Map<string, Score>();
	for (const score of scores) {
		if (score.game !== game) continue;
		const held = best.get(score.by.id);
		if (!held || beats(game, score.value, held.value)) best.set(score.by.id, score);
	}
	return [...best.values()]
		.sort((a, b) =>
			beats(game, a.value, b.value) ? -1 : beats(game, b.value, a.value) ? 1 : a.at - b.at
		)
		.slice(0, limit);
}

/** One player's best at a game, or null if they have not played. */
export function bestFor(
	scores: readonly Score[],
	game: GameId,
	player: string | undefined
): Score | null {
	if (!player) return null;
	return (
		leaderboard(
			scores.filter((score) => score.by.id === player),
			game,
			1
		)[0] ?? null
	);
}
