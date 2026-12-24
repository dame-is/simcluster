import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildGround, outlinesIn, type Ground } from '#lib/directory/ground.ts';
import { away, type Job, type Start } from '#lib/directory/groundwork.ts';
import { buildDirectory } from '#lib/directory/members.ts';
import { buildView, parseGraph, territories } from '#lib/map/networkGraph.ts';
import { readData } from '#lib/map/testAssert.ts';

/*
 * src/lib/directory/groundwork.ts has the ground of the small maps worked
 * out in a worker. These check the asking with something standing in for
 * the worker: that it is started at once and handed its job the moment
 * there is one, that the answer comes back and the worker is stopped, and
 * that every way it can fail hands the work back to the page. And that the
 * ground a worker is able to send is the ground the page would have made.
 */

const sample = parseGraph(readData('simcluster.json'));
const directory = buildDirectory(sample);
const job: Job = { sample, levels: directory.levels };
const whole = () => job;

/** Something standing in for the worker: it keeps what it is sent, and answers or fails when told to. */
function stand() {
	const sent: Job[] = [];
	let started = 0;
	let stopped = 0;
	let heard: (ground: Ground | null) => void = () => {};
	let failed: () => void = () => {};
	const start: Start = (hear, fail) => {
		started++;
		heard = hear;
		failed = fail;
		return { send: (one) => void sent.push(one), stop: () => void stopped++ };
	};
	return {
		start,
		sent,
		answer: (ground: Ground | null) => heard(ground),
		fail: () => failed(),
		get started() {
			return started;
		},
		get stopped() {
			return stopped;
		}
	};
}

/** Something that arrives when told to, as the graph does once it has been read. */
function later<T>() {
	let arrive!: (value: T) => void;
	let fall!: (reason: unknown) => void;
	const source = new Promise<T>((resolve, reject) => {
		arrive = resolve;
		fall = reject;
	});
	return { source, arrive, fall };
}

/** Long enough for everything already waiting to have had its turn. */
const turn = () => new Promise((done) => setTimeout(done, 0));

afterEach(() => {
	vi.useRealTimers();
});

describe('asking a worker for the ground', () => {
	it('starts the worker at once, and hands it the job when there is one', async () => {
		const worker = stand();
		const graph = later<string>();
		const asked = away(worker.start, graph.source, whole);
		await turn();

		// Started while the graph is still being read, with nothing to do yet.
		expect(worker.started).toBe(1);
		expect(worker.sent).toEqual([]);

		graph.arrive('read');
		await turn();
		expect(worker.sent).toEqual([job]);
		expect(worker.stopped).toBe(0);

		const ground = buildGround(sample, directory);
		worker.answer(ground);
		await expect(asked).resolves.toBe(ground);
		expect(worker.stopped).toBe(1);
	});

	it('makes the job from what arrived', async () => {
		const worker = stand();
		const made: Job = { sample, levels: [] };
		const seen: string[] = [];
		void away(worker.start, Promise.resolve('the graph'), (ready) => {
			seen.push(ready);
			return made;
		});
		await turn();

		expect(seen).toEqual(['the graph']);
		expect(worker.sent[0]).toBe(made);
	});

	it('hands the job over ahead of whoever waits on what is made from the same thing', async () => {
		const order: string[] = [];
		const graph = later<string>();
		// The list is made from the graph, and something is waiting to draw it: asked for first.
		const list = graph.source.then((value) => value);
		void list.then(() => order.push('the list is drawn'));
		void away(
			() => ({ send: () => void order.push('the worker has its job'), stop: () => {} }),
			graph.source,
			whole
		);
		graph.arrive('read');
		await turn();

		expect(order).toEqual(['the worker has its job', 'the list is drawn']);
	});

	it('gives back null for a graph with no ground, which is an answer and not a failure', async () => {
		const worker = stand();
		const asked = away(worker.start, Promise.resolve(), whole);
		await turn();
		worker.answer(null);

		await expect(asked).resolves.toBeNull();
	});

	it('hands the work back when the worker fails, before it has its job or after, and stops it', async () => {
		for (const sooner of [true, false]) {
			const worker = stand();
			const graph = later<void>();
			const asked = away(worker.start, graph.source, whole);
			const outcome = asked.then(
				() => 'answered',
				(error: Error) => error.message
			);
			if (!sooner) {
				graph.arrive();
				await turn();
			}
			worker.fail();

			expect(await outcome).toMatch('failed');
			expect(worker.stopped).toBe(1);
			// What comes after that changes nothing, and nothing more is sent.
			graph.arrive();
			await turn();
			worker.answer(buildGround(sample, directory));
			expect(worker.stopped).toBe(1);
			expect(worker.sent).toHaveLength(sooner ? 0 : 1);
		}
	});

	it('hands the work back where there is no worker, or none can be started', async () => {
		await expect(away(() => null, Promise.resolve(), whole)).rejects.toThrow('no worker');
		await expect(
			away(
				() => {
					throw new Error('not allowed here');
				},
				Promise.resolve(),
				whole
			)
		).rejects.toThrow('could not be started');
	});

	it('hands the work back when the job cannot be sent, and stops the worker', async () => {
		let stopped = 0;
		const asked = away(
			() => ({
				send: () => {
					throw new Error('cannot be copied');
				},
				stop: () => void stopped++
			}),
			Promise.resolve(),
			whole
		);

		await expect(asked).rejects.toThrow('could not be asked');
		expect(stopped).toBe(1);
	});

	it('fails as the read failed when there was nothing to hand over, and stops the worker', async () => {
		const worker = stand();
		const graph = later<void>();
		const asked = away(worker.start, graph.source, whole);
		graph.fall(new Error("The map's data didn't load (503)."));

		await expect(asked).rejects.toThrow('503');
		expect(worker.stopped).toBe(1);
		expect(worker.sent).toEqual([]);
	});

	it('gives up on a worker that has not answered long after it had its job', async () => {
		vi.useFakeTimers();
		const worker = stand();
		const graph = later<void>();
		const asked = away(worker.start, graph.source, whole, 5000);
		const outcome = asked.then(
			() => 'answered',
			(error: Error) => error.message
		);
		// However long the graph takes to be read is not the worker's time.
		await vi.advanceTimersByTimeAsync(60_000);
		expect(worker.stopped).toBe(0);
		graph.arrive();
		await vi.advanceTimersByTimeAsync(4999);
		expect(worker.stopped).toBe(0);
		await vi.advanceTimersByTimeAsync(2);

		expect(await outcome).toMatch('too long');
		expect(worker.stopped).toBe(1);
	});

	it('does not wait on the clock once it has its answer', async () => {
		vi.useFakeTimers();
		const worker = stand();
		const asked = away(worker.start, Promise.resolve(), whole, 5000);
		await vi.advanceTimersByTimeAsync(1);
		worker.answer(null);
		await asked;

		expect(vi.getTimerCount()).toBe(0);
	});

	it('takes the first of an answer and a failure, and only that', async () => {
		const worker = stand();
		const asked = away(worker.start, Promise.resolve(), whole);
		await turn();
		const ground = buildGround(sample, directory);
		worker.answer(ground);
		worker.fail();
		worker.answer(null);

		await expect(asked).resolves.toBe(ground);
		expect(worker.stopped).toBe(1);
	});
});

describe('the ground a worker sends', () => {
	it('is the ground the page makes, once it has been copied across', () => {
		const made = buildGround(sample, { levels: job.levels });
		// What a worker is handed and what it hands back are copies, made as the browser makes them.
		const copied = buildGround(structuredClone(job.sample), {
			levels: structuredClone(job.levels)
		});

		expect(made).not.toBeNull();
		expect(structuredClone(copied)).toStrictEqual(made);
	});

	it("is the Map's own: its places and its territories", () => {
		const ground = buildGround(sample, directory)!;
		const everyone = sample.views.find((view) => view.nodes === null)!;
		const view = buildView(sample, everyone.id);

		expect(ground.x).toStrictEqual(view.x);
		expect(ground.y).toStrictEqual(view.y);
		expect(ground.broad).toStrictEqual(territories(view));
		// Every finest community has its outline, and they make up the broad ones.
		const finest = directory.levels.at(-1)!;
		expect([...ground.fine.keys()]).toStrictEqual(finest.clusters);
		const letters = directory.levels[0].clusters;
		expect(letters.flatMap((letter) => outlinesIn(ground, letter))).toHaveLength(
			finest.clusters.length
		);
	});

	it('is nothing for a graph with no view of every account', () => {
		const some = { ...sample, views: sample.views.filter((view) => view.nodes !== null) };

		expect(buildGround(some, directory)).toBeNull();
		expect(buildGround(sample, { levels: [] })).toBeNull();
	});
});
