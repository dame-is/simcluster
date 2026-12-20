import { describe, expect, it } from 'vitest';
import { dateOf, firstDay, promptById, PROMPTS, rotation, START } from './prompts.ts';
import type { Question } from './types.ts';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const N = PROMPTS.length;
/** How the site picked a date's question before members could add any. */
const old = (day: number) => PROMPTS[day % N];

let made = 0;
/** A member's question, added at `at`. */
const question = (at: number, text = `Question ${++made}?`): Question => ({
	id: `did:plc:bo/${String(made).padStart(13, '2')}`,
	text,
	by: { id: 'did:plc:bo', name: 'Bo' },
	at
});

describe('firstDay', () => {
	it('is the first date that had not begun anywhere in the world when the question was added', () => {
		const dec20 = START;
		// Added at 9:00 UTC on 20 December: 21 December had not begun even at UTC+14 (it did at 10:00).
		expect(firstDay(dateOf(dec20) + 9 * HOUR)).toBe(dec20 + 1);
		// Added at 20:00 UTC: 21 December had begun at UTC+14, so the 22nd is the first.
		expect(firstDay(dateOf(dec20) + 20 * HOUR)).toBe(dec20 + 2);
	});
});

describe('rotation', () => {
	it('goes round the site’s own questions in order, as before, while members add none', () => {
		const today = START + 400;
		const { on } = rotation([], today);
		for (let day = START - 30; day <= today; day++) expect(on(day), `day ${day}`).toBe(old(day));
	});

	it('brings a new question up on its first date, then carries on where the round left off', () => {
		const q = question(dateOf(START + 5) + 3 * HOUR);
		const first = firstDay(q.at);
		const { on } = rotation([q], first + N + 2);
		for (let day = START; day < first; day++) expect(on(day)).toBe(old(day));
		expect(on(first).id).toBe(q.id);
		// The site's question due that date comes the next, and the rest one date later than they would have.
		for (let k = 0; k < N; k++) expect(on(first + 1 + k)).toBe(old(first + k));
		// Then the new question has its turn again, round after round.
		expect(on(first + N + 1).id).toBe(q.id);
	});

	it('brings questions added together up on the dates after, in the order they were added', () => {
		const at = dateOf(START + 3) + 2 * HOUR;
		const [a, b, c] = [question(at), question(at + 60_000), question(at + 120_000)];
		const { on } = rotation([c, a, b], START + 20);
		const first = firstDay(at);
		expect([on(first), on(first + 1), on(first + 2)].map((p) => p.id)).toEqual([a.id, b.id, c.id]);
	});

	it('never changes a date’s question once that date has begun somewhere', () => {
		const today = START + 60;
		const without = rotation([], today);
		for (let hour = 0; hour < 24 * 40; hour += 7) {
			const added = dateOf(START) + hour * HOUR;
			const { on } = rotation([question(added)], today);
			// Every date that had begun at UTC+14 by the time it was added.
			for (let day = START; day * DAY - 14 * HOUR <= added; day++) {
				expect(on(day), `added at hour ${hour}, day ${day - START}`).toBe(without.on(day));
			}
		}
	});

	it('lists what has come up, today’s first, and what is waiting, with the date each will come up', () => {
		const today = START + 10;
		const up = question(dateOf(START + 2));
		const soon = question(dateOf(today) - 12 * HOUR);
		const later = question(dateOf(today) - 11 * HOUR);
		const { on, asked, waiting } = rotation([later, up, soon], today);

		expect(asked[0]).toEqual({ prompt: on(today), day: today });
		expect(asked).toHaveLength(N + 1);
		expect(asked.find((t) => t.prompt.id === up.id)?.day).toBe(firstDay(up.at));
		expect(new Set(asked.map((t) => t.prompt.id)).size).toBe(asked.length);
		for (let i = 1; i < asked.length; i++) expect(asked[i].day).toBeLessThan(asked[i - 1].day);

		expect(waiting.map((t) => [t.prompt.id, t.day])).toEqual([
			[soon.id, firstDay(soon.at)],
			[later.id, firstDay(soon.at) + 1]
		]);
		expect(waiting[0].day).toBeGreaterThan(today);
		// What it said was coming is what comes.
		for (const turn of waiting) expect(on(turn.day).id).toBe(turn.prompt.id);
	});

	it('changes nothing up to today when a question that is still waiting is taken back', () => {
		const today = START + 30;
		const kept = [question(dateOf(START + 4)), question(dateOf(START + 9))];
		const waitingOne = question(dateOf(today) - 2 * HOUR);
		const before = rotation([...kept, waitingOne], today);
		const after = rotation(kept, today);
		for (let day = START; day <= today; day++) expect(after.on(day)).toEqual(before.on(day));
	});
});

describe('promptById', () => {
	it('finds the site’s questions and members’ alike', () => {
		const q = question(dateOf(START));
		expect(promptById('rabbit-hole')?.text).toBe(PROMPTS[0].text);
		expect(promptById(q.id, [q])).toMatchObject({ id: q.id, text: q.text, by: q.by });
		expect(promptById(q.id)).toBeUndefined();
	});
});
