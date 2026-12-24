/**
 * A sound as the bytes of a WAV file: sixteen bits a sample, the channels
 * side by side. The music board in the Create room draws a tape into sound
 * (./render.ts) and this makes the file of it, for the site's player and for
 * keeping.
 *
 * Pure, so it can be tested without a browser.
 */

/** The file for some channels of samples between -1 and 1, all the same length. */
export function wavBytes(channels: readonly Float32Array[], sampleRate: number): Uint8Array {
	const count = channels.length;
	const length = channels[0]?.length ?? 0;
	const size = length * count * 2;
	const bytes = new Uint8Array(44 + size);
	const view = new DataView(bytes.buffer);
	const word = (at: number, text: string) => {
		for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i));
	};
	word(0, 'RIFF');
	view.setUint32(4, 36 + size, true);
	word(8, 'WAVE');
	word(12, 'fmt ');
	view.setUint32(16, 16, true);
	// Plain samples, with nothing squeezed.
	view.setUint16(20, 1, true);
	view.setUint16(22, count, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * count * 2, true);
	view.setUint16(32, count * 2, true);
	view.setUint16(34, 16, true);
	word(36, 'data');
	view.setUint32(40, size, true);
	let at = 44;
	for (let i = 0; i < length; i++) {
		for (let c = 0; c < count; c++, at += 2) {
			const sample = Math.max(-1, Math.min(1, channels[c][i]));
			view.setInt16(at, Math.round(sample * 32767), true);
		}
	}
	return bytes;
}

/** A sound's outline for drawing: the loudest it gets in each of `count` slices, from 0 to 1. */
export function peaksOf(samples: Float32Array, count = 160): number[] {
	const peaks: number[] = [];
	for (let i = 0; i < count; i++) {
		const from = Math.floor((i * samples.length) / count);
		const to = Math.floor(((i + 1) * samples.length) / count);
		let most = 0;
		// Every eighth sample is plenty for a picture.
		for (let j = from; j < to; j += 8) most = Math.max(most, Math.abs(samples[j]));
		peaks.push(Math.round(Math.min(1, most * 1.6) * 100) / 100);
	}
	return peaks;
}
