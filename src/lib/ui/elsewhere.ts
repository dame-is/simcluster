/*
 * How a mark has its outlines worked out off the page's own thread.
 *
 * Working them out is most of what a moving mark costs (src/lib/ui/mark.ts),
 * and it moves most while a page is opening, which is when the page has most
 * else to do: on a slow phone the mark took a third or more of the time the
 * page's code ran while going from one room to another. A worker
 * (src/lib/ui/outlines.worker.ts) does those sums beside the page, and what
 * is left for the page is to write the answer down.
 *
 * `helper` gives a mark its `far`. The worker is started the first time a
 * mark asks, and until it has answered once nothing is sent to it, so a mark
 * never waits on a worker that is still loading, or on one that never does.
 * If it fails, everything it was asked for is answered with null, each mark
 * goes back to working its outlines out on the page, and it is not tried
 * again.
 *
 * The queue is plain so it can be tested with something standing in for the
 * worker. `elsewhere` is the one with the real worker, which
 * src/lib/ui/Logo.svelte gives each mark that moves.
 */
import type { Elsewhere } from './mark.ts';

/** What a worker is sent: where a mark's accounts are, as `outlines` takes them. An id of 0 only asks whether it is there. */
export interface Request {
	id: number;
	X: Float32Array;
	Y: Float32Array;
	W: Float32Array;
	reach: Float32Array;
	step: number;
}
/** What it sends back. */
export interface Answer {
	id: number;
	paths: string[];
}
/** As much of a worker as is used here: something to send to, and to stop. */
export interface Hand {
	send(request: Request): void;
	stop(): void;
}
/**
 * Makes the worker, given what to call with each answer and what to call if
 * it fails. It gives null, or throws, where there is none to be had.
 */
export type Start = (heard: (answer: Answer) => void, failed: () => void) => Hand | null;

const NOBODY = new Float32Array(0);

/** Somewhere else for marks to have their outlines worked out, by whatever `start` makes. */
export function helper(start: Start): Elsewhere {
	let hand: Hand | null | undefined;
	let ready = false;
	let last = 0;
	const waiting = new Map<number, (paths: string[] | null) => void>();

	/** No worker after all: everyone waiting is told, and nothing more is sent. */
	const giveUp = () => {
		const told = [...waiting.values()];
		waiting.clear();
		ready = false;
		try {
			hand?.stop();
		} catch {
			// It was not there to stop.
		}
		hand = null;
		for (const then of told) then(null);
	};

	const heard = ({ id, paths }: Answer) => {
		if (hand === null) return;
		ready = true;
		const then = waiting.get(id);
		if (!then) return;
		waiting.delete(id);
		then(paths);
	};

	const begin = () => {
		try {
			hand = start(heard, giveUp);
		} catch {
			hand = null;
		}
		if (!hand) return;
		try {
			// Nothing to work out: only to hear that it is there.
			hand.send({ id: 0, X: NOBODY, Y: NOBODY, W: NOBODY, reach: NOBODY, step: 1 });
		} catch {
			giveUp();
		}
	};

	return (X, Y, W, reach, step, then) => {
		if (hand === undefined) begin();
		if (!hand || !ready) return false;
		const id = ++last;
		waiting.set(id, then);
		try {
			hand.send({ id, X, Y, W, reach, step });
		} catch {
			waiting.delete(id);
			giveUp();
			return false;
		}
		return true;
	};
}

/**
 * The page's own: one worker for every mark on it, started when the first of
 * them moves. Where a browser has no workers, or the worker's file does not
 * load, the marks work their outlines out on the page as they always did.
 */
export const elsewhere: Elsewhere = helper((heard, failed) => {
	if (typeof Worker === 'undefined') return null;
	const worker = new Worker(new URL('./outlines.worker.ts', import.meta.url), { type: 'module' });
	worker.onmessage = (event: MessageEvent<Answer>) => heard(event.data);
	worker.onerror = failed;
	worker.onmessageerror = failed;
	return { send: (request) => worker.postMessage(request), stop: () => worker.terminate() };
});
