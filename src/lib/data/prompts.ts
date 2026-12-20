/**
 * The icebreaker questions, and which one is up on a given date.
 *
 * The site has its own questions (PROMPTS), and members add more (their
 * `net.simcluster.question` records, which reach here as `Question`s). One
 * comes up each date, the same for everyone:
 *
 * - a question that has not come up yet, if one is waiting: the one added
 *   first;
 * - otherwise whichever has gone longest since it was last up.
 *
 * So a new question comes up a day or two after it is added, in its turn,
 * and then goes round with the rest. With no questions from members, that is
 * the site's own questions in order, one a date, as they went before members
 * could add any.
 *
 * Dates turn over at local midnight. A question joins on the first date that
 * had not begun anywhere in the world when it was added, so a date's question
 * does not change once that date has begun somewhere. Two things can still
 * move it: a question that has already come up being taken away (by the
 * group, or by its author with another app), which moves every turn after it
 * along; and a question whose `createdAt` is dated in the past, since its
 * date is whatever the member's app wrote.
 */

import type { Author, Question } from './types.ts';

/** A question as the icebreakers show it. A member's has who added it, and when. */
export type Prompt = { id: string; text: string; by?: Author; at?: number };

/**
 * The site's own questions, in the order they first came up. Changing this
 * list changes which question comes up on which date from then on, so new
 * questions are better added by members, on the Icebreakers page.
 */
export const PROMPTS: Prompt[] = [
	{ id: 'rabbit-hole', text: 'What is the last rabbit hole you fell down?' },
	{ id: 'first-online', text: 'What was the first place online that felt like yours?' },
	{
		id: 'small-tool',
		text: 'What small tool or app do you use every day that few people know about?'
	},
	{ id: 'changed-mind', text: 'What did you change your mind about recently?' },
	{ id: 'make', text: 'What are you making right now, however small?' },
	{ id: 'follow', text: 'Who is an account you would tell everyone here to follow, and why?' },
	{ id: 'weird-skill', text: 'What is a skill you have that never comes up?' },
	{ id: 'place', text: 'Where do you do your best thinking?' },
	{ id: 'comfort', text: 'What do you put on when you need comfort: a film, an album, a game?' },
	{ id: 'build-here', text: 'If you could add one room to this site, what would it be?' },
	{ id: 'learned', text: 'What is something you learned from someone in the simcluster?' },
	{ id: 'unpopular', text: 'What is a harmless opinion you will defend to the end?' }
];

const DAY = 86_400_000;

/** How far ahead of UTC any clock runs: a date begins first at UTC+14. */
const EARLIEST = 14 * 3_600_000;

/** The date members' questions began to join: 20 December 2026. Before it, the site's own went round in order. */
export const START = Math.floor(Date.UTC(2026, 11, 20) / DAY);

/** A date, as a whole number of days since 1 January 1970, going by the local clock. */
export function dayOf(now: number): number {
	const local = now - new Date(now).getTimezoneOffset() * 60_000;
	return Math.floor(local / DAY);
}

/** Midnight at the start of a date, in UTC: format it with `timeZone: 'UTC'` to name the date. */
export const dateOf = (day: number) => day * DAY;

/** The first date a question added at `at` can come up on: the first that had not begun anywhere by then. */
export const firstDay = (at: number) => Math.floor((at + EARLIEST) / DAY) + 1;

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Before START, the site's own questions in order, one a date. */
const before = (day: number) => PROMPTS[mod(day, PROMPTS.length)];

const asPrompt = (q: Question): Prompt => ({ id: q.id, text: q.text, by: q.by, at: q.at });

/** A question, and a date it was up or will be. */
export type Turn = { prompt: Prompt; day: number };

export type Rotation = {
	/** The question up on a date. */
	on(day: number): Prompt;
	/** Every question that has come up by `today`, with the last date it was up: today's first. */
	asked: Turn[];
	/** Members' questions that have not come up by `today`, each with the date it will, soonest first. */
	waiting: Turn[];
};

/**
 * Who is up on each date, worked out from START every time. There are two
 * queues: the questions that have come up, the one up longest ago at the
 * front, and members' questions that have not, in the order they were
 * added. Each date takes the front of the second if that question may come
 * up yet, and the front of the first otherwise, and puts whatever came up at
 * the back of the first. On START the first queue is the site's questions as
 * they stood the day before: the same order they had been going round in.
 */
export function rotation(questions: readonly Question[], today: number): Rotation {
	const n = PROMPTS.length;
	const next = mod(START, n);
	const round = PROMPTS.map((_, k) => PROMPTS[(next + k) % n]);
	const last = new Map(round.map((prompt, k) => [prompt.id, START - n + k]));
	const queue = [...questions]
		.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
		.map((q) => ({ prompt: asPrompt(q), first: firstDay(q.at) }));

	const days: Prompt[] = [];
	/** The next date's question, and whether it is a member's coming up for the first time. */
	function step(): { prompt: Prompt; first: boolean } {
		const day = START + days.length;
		const fresh = queue.length > 0 && queue[0].first <= day;
		const prompt = fresh ? queue.shift()!.prompt : round.shift()!;
		round.push(prompt);
		days.push(prompt);
		return { prompt, first: fresh };
	}

	for (let day = START; day <= today; day++) last.set(step().prompt.id, day);
	// The first queue is in the order its questions were last up, so the latest is at the back.
	const asked = [...round].reverse().map((prompt) => ({ prompt, day: last.get(prompt.id)! }));

	const waiting: Turn[] = [];
	while (queue.length) {
		const day = START + days.length;
		const { prompt, first } = step();
		if (first) waiting.push({ prompt, day });
	}

	return {
		on(day) {
			if (day < START) return before(day);
			while (START + days.length <= day) step();
			return days[day - START];
		},
		asked,
		waiting
	};
}

/** Today's question. */
export function promptOfDay(now: number, questions: readonly Question[] = []): Prompt {
	const today = dayOf(now);
	return rotation(questions, today).on(today);
}

/** A question by its id: one of the site's, or a member's. */
export const promptById = (id: string, questions: readonly Question[] = []): Prompt | undefined => {
	const own = PROMPTS.find((p) => p.id === id);
	if (own) return own;
	const theirs = questions.find((q) => q.id === id);
	return theirs ? asPrompt(theirs) : undefined;
};
