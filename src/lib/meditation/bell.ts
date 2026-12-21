/**
 * The meditation room's bell: a struck bowl, made in the browser with Web
 * Audio, so there is no sound file to fetch.
 *
 * A bowl rings at a few pitches at once that are not whole multiples of
 * the lowest, and the higher ones die away first; each comes in a close
 * pair, a hair apart, which is what makes a bowl's slow waver. The ones
 * here are near the ratios measured on singing bowls (about 1, 2.76, 5.4
 * and 8.9 times the lowest), by ear rather than from any one bowl.
 *
 * A browser plays nothing until the page has been pressed, so the bell is
 * woken by the press that begins or joins a sit (`wake`). After that, each
 * ring is set on the sound card's own clock (`ring`), which a hidden tab
 * does not slow down the way it slows timers, so the bell at the end of a
 * sit comes on time with the tab in the background. A computer that goes
 * to sleep stops that clock, so whoever sets a ring sets it again from time
 * to time while it is still far off (src/lib/meditation/sitting.svelte.ts).
 */

/** The lowest pitch, in hertz: about the G below middle C. */
const NOTE = 196;

/** Each part of the sound: how far above the note, how loud, and how many seconds it takes to die away. */
const PARTIALS: readonly { ratio: number; gain: number; decay: number }[] = [
	{ ratio: 1, gain: 1, decay: 9 },
	{ ratio: 1.004, gain: 0.55, decay: 8 },
	{ ratio: 2.76, gain: 0.42, decay: 5.5 },
	{ ratio: 2.765, gain: 0.25, decay: 5 },
	{ ratio: 5.4, gain: 0.2, decay: 2.8 },
	{ ratio: 5.41, gain: 0.12, decay: 2.5 },
	{ ratio: 8.93, gain: 0.08, decay: 1.4 }
];

/** How loud the bell is, all told: soft, since it is heard in a quiet room. */
const VOLUME = 0.22;

let audio: AudioContext | null = null;

function context(): AudioContext | null {
	if (typeof window === 'undefined') return null;
	const Kind =
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!Kind) return null;
	audio ??= new Kind();
	return audio;
}

/**
 * Let the bell ring from now on. Call it from a press: a browser lets a
 * page make sound only once it has been pressed. Whether it may.
 */
export async function wake(): Promise<boolean> {
	const ctx = context();
	if (!ctx) return false;
	if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
	return ctx.state === 'running';
}

/** Whether the bell can ring without a press first. */
export const awake = () => audio?.state === 'running';

/** One strike of the bowl at `when`, on the sound card's clock. */
function strike(ctx: AudioContext, when: number, loud: number): AudioScheduledSourceNode[] {
	const out = ctx.createGain();
	out.gain.value = VOLUME * loud;
	out.connect(ctx.destination);
	let playing = PARTIALS.length;
	return PARTIALS.map(({ ratio, gain, decay }) => {
		const tone = ctx.createOscillator();
		tone.frequency.value = NOTE * ratio;
		const level = ctx.createGain();
		level.gain.setValueAtTime(0, when);
		level.gain.linearRampToValueAtTime(gain, when + 0.006);
		level.gain.exponentialRampToValueAtTime(0.0001, when + decay);
		tone.connect(level).connect(out);
		tone.start(when);
		tone.stop(when + decay + 0.05);
		tone.onended = () => {
			level.disconnect();
			if (--playing === 0) out.disconnect();
		};
		return tone;
	});
}

/**
 * Ring the bell at `at` (milliseconds, by the clock), `times` times, a few
 * seconds apart: at once, if `at` has gone. Gives a function that stops
 * the strikes that have not sounded yet; one already sounding is left to
 * die away, rather than cut off with a click. Nothing rings if the bell
 * has not been woken.
 */
export function ring(at: number, { times = 1, gap = 5, loud = 1 } = {}): () => void {
	const ctx = audio;
	if (!ctx || ctx.state !== 'running') return () => undefined;
	const first = ctx.currentTime + Math.max(0, (at - Date.now()) / 1000);
	const strikes = Array.from({ length: times }, (_, i) => {
		const when = first + i * gap;
		return { when, tones: strike(ctx, when, loud) };
	});
	return () => {
		for (const { when, tones } of strikes) {
			if (when <= ctx.currentTime) continue;
			for (const tone of tones) {
				try {
					tone.stop();
				} catch {
					// It has stopped already.
				}
			}
		}
	};
}
