import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Knob from './Knob.svelte';

const props = { label: 'Tempo', value: 96, min: 60, max: 180, oninput: () => {} };

describe('Knob', () => {
	it('is a slider that says what it sets, how far it goes and where it is', () => {
		const { body } = render(Knob, {
			props: { ...props, text: (bpm: number) => `${bpm} beats a minute` }
		});
		expect(body).toMatch(/role="slider"[^>]*aria-label="Tempo"/);
		expect(body).toContain('aria-valuemin="60"');
		expect(body).toContain('aria-valuemax="180"');
		expect(body).toContain('aria-valuenow="96"');
		expect(body).toContain('aria-valuetext="96 beats a minute"');
		expect(body).toContain('tabindex="0"');
	});

	it('points seven o’clock at its lowest, five at its highest and straight up half way', () => {
		const turned = (value: number) =>
			render(Knob, { props: { ...props, value } }).body.match(/rotate: (-?[\d.]+)deg/)?.[1];
		expect(turned(60)).toBe('-135');
		expect(turned(120)).toBe('0');
		expect(turned(180)).toBe('135');
	});

	it('fills its arc from the start, or from the middle when it rests there', () => {
		const arc = (more: object) =>
			render(Knob, { props: { ...props, ...more } }).body.match(
				/stroke-dasharray="([\d.]+) 100"\s+stroke-dashoffset="(-?[\d.]+)"/
			);
		expect(arc({ value: 120 })?.slice(1)).toEqual(['37.5', '0']);
		// A pan a quarter of the way to the right fills from the middle to there.
		expect(arc({ value: 50, min: -100, max: 100, bipolar: true })?.slice(1)).toEqual([
			'18.75',
			'-37.5'
		]);
	});

	it('writes its name under it, a caption in its place, or nothing', () => {
		expect(render(Knob, { props }).body).toMatch(/class="what[^"]*">Tempo</);
		const said = render(Knob, { props: { ...props, caption: '96 bpm' } }).body;
		expect(said).toContain('96 bpm');
		expect(said).not.toMatch(/class="what/);
		expect(render(Knob, { props: { ...props, named: false } }).body).not.toMatch(/cr-name/);
	});
});
