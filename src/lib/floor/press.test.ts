import { describe, expect, it } from 'vitest';
import { press, WANDER } from './press.ts';

const down = (x: number, y: number) => ({ type: 'mousedown', clientX: x, clientY: y });
const to = (x: number, y: number) => ({ type: 'mousemove', clientX: x, clientY: y });

describe('press', () => {
	it('gives back how things stood after a press that wandered a little', () => {
		const p = press<string>();
		p.start(down(100, 100), 'before');
		p.move(to(101, 100));
		p.move(to(100 + WANDER - 1, 102));
		expect(p.end()).toBe('before');
	});

	it('gives back nothing after a still press, since nothing moved', () => {
		const p = press<string>();
		p.start(down(100, 100), 'before');
		expect(p.end()).toBeNull();
	});

	it('is a drag once the mouse has gone further than WANDER, even if it comes back', () => {
		const p = press<string>();
		p.start(down(100, 100), 'before');
		p.move(to(100 + WANDER + 1, 100));
		p.move(to(100, 100));
		expect(p.end()).toBeNull();
	});

	it('leaves a finger, a wheel and a move of its own to d3', () => {
		const touch = press<string>();
		touch.start({ type: 'touchstart' }, 'before');
		touch.move({ type: 'touchmove' });
		expect(touch.end()).toBeNull();

		// A wheel turned while the mouse is down moves the canvas: that is no press.
		const wheel = press<string>();
		wheel.start(down(100, 100), 'before');
		wheel.move({ type: 'wheel', clientX: 100, clientY: 100 });
		expect(wheel.end()).toBeNull();

		// The canvas moving by itself has no event, and starts nothing.
		const own = press<string>();
		own.start(null, 'before');
		own.move(null);
		expect(own.end()).toBeNull();
	});

	it('starts afresh with each gesture', () => {
		const p = press<string>();
		p.start(down(100, 100), 'first');
		p.move(to(400, 100));
		expect(p.end()).toBeNull();
		p.start(down(50, 50), 'second');
		p.move(to(52, 51));
		expect(p.end()).toBe('second');
		expect(p.end()).toBeNull();
	});
});
