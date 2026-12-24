import { describe, expect, it } from 'vitest';
import { elsewhere, helper, type Answer, type Request } from '#lib/ui/elsewhere.ts';

/*
 * src/lib/ui/elsewhere.ts is how a mark has its outlines worked out off the
 * page's own thread. These check its queue with something standing in for
 * the worker: that nothing waits on a worker that is not there yet, that
 * each answer reaches whoever asked, and that a worker that fails leaves
 * every mark drawing as it did before there was one.
 */

const none = new Float32Array(0);

/** Something standing in for the worker: it keeps what it is sent, and answers when told to. */
function stand() {
	const sent: Request[] = [];
	let heard: (answer: Answer) => void = () => {};
	let failed: () => void = () => {};
	let started = 0;
	let stopped = 0;
	const far = helper((hear, fail) => {
		started++;
		heard = hear;
		failed = fail;
		return { send: (request) => void sent.push(request), stop: () => void stopped++ };
	});
	/** Ask as a mark does. What comes back says whether it was taken on, and holds the answer once there is one. */
	const ask = (step = 2.5) => {
		const asked: { taken: boolean; got?: string[] | null } = { taken: false };
		asked.taken = far(none, none, none, none, step, (paths) => (asked.got = paths));
		return asked;
	};
	return {
		ask,
		sent,
		answer: (id: number, paths: string[] = [`for ${id}`]) => heard({ id, paths }),
		fail: () => failed(),
		get started() {
			return started;
		},
		get stopped() {
			return stopped;
		}
	};
}

describe('asking for outlines elsewhere', () => {
	it('starts the worker the first time a mark asks, and sends it nothing to do until it has answered', () => {
		const worker = stand();
		expect(worker.started).toBe(0);

		expect(worker.ask().taken).toBe(false);
		expect(worker.ask().taken).toBe(false);

		expect(worker.started).toBe(1);
		// Only the question of whether it is there.
		expect(worker.sent.map((request) => request.id)).toEqual([0]);
	});

	it('takes the work on once the worker is there, and gives each answer to whoever asked', () => {
		const worker = stand();
		worker.ask();
		worker.answer(0);
		const first = worker.ask(2.5);
		const second = worker.ask(1.2);

		expect([first.taken, second.taken]).toEqual([true, true]);
		expect(worker.sent.slice(1).map((request) => request.step)).toEqual([2.5, 1.2]);

		// Answered out of turn.
		worker.answer(worker.sent[2].id, ['second']);
		expect(first.got).toBeUndefined();
		expect(second.got).toEqual(['second']);
		worker.answer(worker.sent[1].id, ['first']);
		expect(first.got).toEqual(['first']);
	});

	it('answers each once, and ignores an answer nobody is waiting for', () => {
		const worker = stand();
		worker.ask();
		worker.answer(0);
		const asked = worker.ask();
		const { id } = worker.sent[1];
		worker.answer(id, ['once']);
		worker.answer(id, ['twice']);
		worker.answer(99);

		expect(asked.got).toEqual(['once']);
	});

	it('tells everyone waiting when the worker fails, and does not try again', () => {
		const worker = stand();
		worker.ask();
		worker.answer(0);
		const waiting = [worker.ask(), worker.ask()];
		worker.fail();

		expect(waiting.map((asked) => asked.got)).toEqual([null, null]);
		expect(worker.stopped).toBe(1);
		expect(worker.ask().taken).toBe(false);
		expect(worker.started).toBe(1);
		// An answer that was on its way is too late.
		worker.answer(worker.sent[1].id, ['late']);
		expect(waiting[0].got).toBeNull();
	});

	it('gives up on a worker that fails before it has answered at all', () => {
		const worker = stand();
		worker.ask();
		worker.fail();
		worker.answer(0);

		expect(worker.ask().taken).toBe(false);
		expect(worker.started).toBe(1);
		expect(worker.sent).toHaveLength(1);
	});

	it('does without where no worker can be made', () => {
		let tried = 0;
		const refused = helper(() => {
			tried++;
			throw new Error('no workers here');
		});
		const absent = helper(() => null);
		const then = () => {};

		for (const far of [refused, absent, refused]) {
			expect(far(none, none, none, none, 2.5, then)).toBe(false);
		}
		expect(tried).toBe(1);
	});

	it('gives up when the worker cannot be sent to', () => {
		let closed = false;
		let heard: (answer: Answer) => void = () => {};
		const far = helper((hear) => {
			heard = hear;
			return {
				send: () => {
					if (closed) throw new Error('gone');
				},
				stop: () => {}
			};
		});
		const got: (string[] | null)[] = [];
		const then = (paths: string[] | null) => void got.push(paths);
		far(none, none, none, none, 2.5, then);
		heard({ id: 0, paths: [] });
		expect(far(none, none, none, none, 2.5, then)).toBe(true);
		closed = true;

		// The one that could not be sent is done here, and the one still out is told so.
		expect(far(none, none, none, none, 2.5, then)).toBe(false);
		expect(got).toEqual([null]);
		closed = false;
		expect(far(none, none, none, none, 2.5, then)).toBe(false);
	});

	it('has no worker to ask where tests run, so a mark there draws for itself', () => {
		expect(elsewhere(none, none, none, none, 2.5, () => {})).toBe(false);
	});
});
