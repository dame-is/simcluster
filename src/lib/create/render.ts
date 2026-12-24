/**
 * A tape drawn into sound without being played: the whole of it, going round
 * a few times, faster than it would take to hear. The board in the Create
 * room does this to hand a tape to the site's player and to make a file of
 * it. It is played by the same engine as the speakers' (./sounds.ts), so the
 * file is what was heard.
 *
 * It needs a browser's audio, so it is not tested by itself. ./wav.ts, which
 * writes the file's bytes, is.
 */

import { engine } from './sounds.ts';
import { loopSteps, stepSeconds, STEPS, swingAt, type Tape } from './tape.ts';
import { wavBytes } from './wav.ts';

const RATE = 44100;

/** How long the last notes are given to ring out, in seconds. */
const TAIL = 2.6;

/** How long a tape is as a file that goes round `rounds` times, in seconds. */
export const drawnSeconds = (tape: Tape, rounds: number) =>
	loopSteps(tape) * rounds * stepSeconds(tape.bpm) + TAIL;

/**
 * The tape as sound, going round `rounds` times. Notes waiting in the graph
 * cost time on every block drawn, so where the browser can pause a drawing
 * each bar is set up only half a bar before it is reached.
 */
export async function drawn(
	tape: Tape,
	takes: (id: string) => AudioBuffer | null,
	rounds: number
): Promise<AudioBuffer> {
	const step = stepSeconds(tape.bpm);
	const length = loopSteps(tape);
	const bars = tape.bars * rounds;
	const bar = STEPS * step;
	const offline = new OfflineAudioContext(2, Math.ceil(RATE * drawnSeconds(tape, rounds)), RATE);
	const sound = engine(offline, offline.destination, () => tape, takes);
	const setUp = (i: number) => {
		const pass = Math.floor(i / tape.bars);
		const from = (i % tape.bars) * STEPS;
		sound.schedule(
			from,
			from + STEPS,
			(at) => 0.05 + (pass * length + at) * step + swingAt(tape, at),
			-1
		);
	};
	setUp(0);
	if (typeof offline.suspend === 'function') {
		for (let i = 1; i < bars; i++) {
			// A drawing can only pause on the edge of a block of 128 samples.
			const at = (Math.round((Math.max(0.01, 0.05 + i * bar - bar / 2) * RATE) / 128) * 128) / RATE;
			void offline.suspend(at).then(() => {
				setUp(i);
				void offline.resume();
			});
		}
	} else {
		for (let i = 1; i < bars; i++) setUp(i);
	}
	return offline.startRendering();
}

/** A sound as a WAV file. */
export function fileOf(sound: AudioBuffer): Blob {
	const channels = Array.from({ length: sound.numberOfChannels }, (_, i) =>
		sound.getChannelData(i)
	);
	return new Blob([wavBytes(channels, sound.sampleRate) as BlobPart], { type: 'audio/wav' });
}

/** A tape's name as a file's: letters, figures and hyphens. */
export const fileName = (tape: Tape) =>
	`${
		tape.name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '') || 'tape'
	}.wav`;
