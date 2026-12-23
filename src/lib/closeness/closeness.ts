/**
 * How far an account is from the simcluster and simfriends labels, from the
 * labeler's own answer (`ooo.ver.mods.temp.getScores`): reading that answer,
 * and what is said about it. closeness.svelte.ts asks for it, rings.ts turns
 * it into a picture, and Closeness.svelte and Newcomer.svelte show both. Pure,
 * so it can be tested.
 *
 * Each label has a score from -1 to 1, and 0 is its line: at 0 or above the
 * account has the label. The method's lexicon says its shape may change (the
 * `temp` in its name), so an answer that doesn't read is told apart from one
 * with no score in it.
 */

import { longDate } from '#lib/directory/load.ts';
import type { Tier } from '#lib/directory/members.ts';

/** The labeler's value for each label. It has others, for neighbourhoods, which are left alone here. */
const VALUES: Record<Tier, string> = {
	simcluster: 'simcluster',
	simfriends: 'simcluster-friends'
};

const TIERS = Object.keys(VALUES) as Tier[];

export type Closeness = {
	/** The day the labeler worked the scores out, as YYYY-MM-DD. */
	snapshot: string;
	/** A score for each label it gave one for. Empty when it had none for the account. */
	scores: Partial<Record<Tier, number>>;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
	!!value && typeof value === 'object' && !Array.isArray(value);

/** What the labeler said of `did`, or null when its answer isn't one this reads. */
export function closenessFrom(answer: unknown, did: string): Closeness | null {
	if (!isObject(answer) || !isObject(answer.accounts)) return null;
	const { snapshot, accounts } = answer;
	if (typeof snapshot !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(snapshot)) return null;
	const given = Object.hasOwn(accounts, did) ? accounts[did] : {};
	if (!isObject(given)) return null;
	const scores: Closeness['scores'] = {};
	for (const tier of TIERS) {
		const score = given[VALUES[tier]];
		if (typeof score === 'number' && score >= -1 && score <= 1) scores[tier] = score;
	}
	return { snapshot, scores };
}

/** Whether a score is on the label's side of the line. */
export const isOver = (score: number) => score >= 0;

/**
 * The scores to show, in order. The labeler gives an account simcluster or
 * simfriends, by how deep it sits, and simcluster is the deeper. So for one
 * over that line the other has nothing to add.
 */
export function rowsOf({ scores }: Closeness): { tier: Tier; score: number }[] {
	const rows = TIERS.flatMap((tier) => {
		const score = scores[tier];
		return score === undefined ? [] : [{ tier, score }];
	});
	return rows[0]?.tier === 'simcluster' && isOver(rows[0].score) ? [rows[0]] : rows;
}

/** Where they stand, in a sentence or two. Null when there is no score to go by. */
export function standingLine({ scores }: Closeness): string | null {
	const { simcluster: inner, simfriends: outer } = scores;
	if (inner !== undefined && isOver(inner)) return 'You’re inside the simcluster line.';
	if (outer === undefined)
		return inner === undefined ? null : 'You’re outside the simcluster line.';
	if (isOver(outer)) return 'You’re inside the simfriends line. The next one in is simcluster.';
	return 'You’re outside both lines. The first one in is simfriends.';
}

/**
 * For someone over a line who isn't on the saved list that invitations go by:
 * why nothing has come of it. Null for anyone under both lines.
 */
export const lateLine = ({ scores }: Closeness, saved: string): string | null =>
	Object.values(scores).some(isOver)
		? `Invitations go by a list saved on ${longDate(saved)}, and you weren’t on it then.`
		: null;

/** A score as it is written, with its sign: "+0.12", "−0.30", "0.00". */
export function written(score: number): string {
	const size = Math.abs(score).toFixed(2);
	return Number(size) === 0 ? size : `${score < 0 ? '−' : '+'}${size}`;
}
