import { describe, expect, it } from 'vitest';
import { peaksOf, wavBytes } from './wav.ts';

describe('a sound as a WAV file', () => {
	const left = Float32Array.from([0, 1, -1, 0.5]);
	const right = Float32Array.from([0, -2, 2, -0.5]);
	const bytes = wavBytes([left, right], 44100);
	const view = new DataView(bytes.buffer);
	const word = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

	it('opens with what a WAV file opens with', () => {
		expect(word(0)).toBe('RIFF');
		expect(word(8)).toBe('WAVE');
		expect(word(12)).toBe('fmt ');
		expect(word(36)).toBe('data');
		expect(view.getUint32(4, true)).toBe(bytes.length - 8);
	});

	it('says how it is written: plain, two channels, sixteen bits', () => {
		expect(view.getUint16(20, true)).toBe(1);
		expect(view.getUint16(22, true)).toBe(2);
		expect(view.getUint32(24, true)).toBe(44100);
		expect(view.getUint32(28, true)).toBe(44100 * 4);
		expect(view.getUint16(32, true)).toBe(4);
		expect(view.getUint16(34, true)).toBe(16);
		expect(view.getUint32(40, true)).toBe(16);
		expect(bytes.length).toBe(44 + 16);
	});

	it('writes the channels side by side, and holds a sample that is too loud to the loudest', () => {
		const samples = Array.from({ length: 8 }, (_, i) => view.getInt16(44 + i * 2, true));
		expect(samples).toEqual([0, 0, 32767, -32767, -32767, 32767, 16384, -16383]);
	});

	it('writes a file with no sound in it for no channels', () => {
		expect(wavBytes([], 44100).length).toBe(44);
	});
});

describe('a sound’s outline', () => {
	it('is the loudest of each slice, from 0 to 1', () => {
		const samples = new Float32Array(1600);
		samples[0] = 0.25;
		samples[808] = -0.5;
		const peaks = peaksOf(samples, 2);
		expect(peaks).toEqual([0.4, 0.8]);
		expect(peaksOf(new Float32Array(1600).fill(1), 4)).toEqual([1, 1, 1, 1]);
	});
});
