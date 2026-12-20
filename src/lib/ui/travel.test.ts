import { describe, expect, it } from 'vitest';
import { PROMPTS, promptOfDay } from '../data/prompts.ts';
import { placeFor } from '../place.ts';
import { roomById } from '../rooms.ts';
import { depthOf, heading, moveBetween } from './travel.ts';

const NOW = Date.UTC(2026, 11, 20, 12);
const at = (path: string) => new URL(path, 'http://127.0.0.1');
const move = (from: string, to: string) => moveBetween(at(from), at(to), NOW);

describe('depthOf', () => {
	it('counts the floor as the top, and a room or a page as one level down', () => {
		expect(depthOf(placeFor('/'))).toBe(0);
		expect(depthOf(placeFor('/chat'))).toBe(1);
		expect(depthOf(placeFor('/about'))).toBe(1);
	});

	it('counts what a room opens as a level further down', () => {
		expect(depthOf(placeFor('/forum', '?thread=abc'))).toBe(2);
		expect(depthOf(placeFor('/arcade/circle'))).toBe(2);
		expect(depthOf(placeFor('/landmarks/top-chicken'))).toBe(2);
	});
});

describe('moveBetween', () => {
	it('goes into a room from the floor and back out to it', () => {
		expect(move('/', '/chat')).toEqual({ kind: 'enter', room: roomById('chat') });
		expect(move('/chat', '/')).toEqual({ kind: 'leave', room: roomById('chat') });
	});

	it('still names the room when the floor is left for something inside one', () => {
		expect(move('/', '/forum?thread=abc')).toEqual({ kind: 'enter', room: roomById('forum') });
		expect(move('/arcade/circle', '/')).toEqual({ kind: 'leave', room: roomById('arcade') });
	});

	it('goes across from one room to another, however deep either is', () => {
		expect(move('/chat', '/lab')).toEqual({
			kind: 'across',
			from: roomById('chat'),
			to: roomById('lab')
		});
		expect(move('/forum?thread=abc', '/arcade/circle')?.kind).toBe('across');
	});

	it('goes deeper into what a room holds, and comes back up', () => {
		expect(move('/forum', '/forum?thread=abc')).toEqual({ kind: 'deeper' });
		expect(move('/forum?thread=abc', '/forum')).toEqual({ kind: 'shallower' });
		expect(move('/arcade', '/arcade/circle')).toEqual({ kind: 'deeper' });
		expect(move('/landmarks/top-chicken', '/landmarks')).toEqual({ kind: 'shallower' });
	});

	it('takes an earlier icebreaker as a level down from today’s', () => {
		const today = promptOfDay(NOW);
		const earlier = PROMPTS.find((p) => p.id !== today.id)!;
		expect(move('/icebreakers', `/icebreakers?q=${earlier.id}`)).toEqual({ kind: 'deeper' });
		expect(move(`/icebreakers?q=${earlier.id}`, '/icebreakers')).toEqual({ kind: 'shallower' });
	});

	it('is not a move when the page stays and something about it changes', () => {
		expect(move('/forum?thread=abc', '/forum?thread=def')).toBeNull();
		expect(move('/map', '/map?account=someone.example')).toBeNull();
		expect(move('/directory', '/directory?q=moss')).toBeNull();
		expect(move('/', '/')).toBeNull();
	});

	it('is a plain step between pages of the same room at the same depth', () => {
		expect(move('/arcade/circle', '/arcade/reaction')).toEqual({ kind: 'step' });
	});

	it('is a plain step to and from the pages that are not rooms', () => {
		expect(move('/', '/about')).toEqual({ kind: 'step' });
		expect(move('/about', '/')).toEqual({ kind: 'step' });
		expect(move('/group', '/about')).toEqual({ kind: 'step' });
		expect(move('/about', '/chat')).toEqual({ kind: 'step' });
	});
});

describe('heading', () => {
	const chat = roomById('chat')!;
	const lab = roomById('lab')!;

	it('is one step long', () => {
		for (const arrangement of ['wide', 'tall'] as const) {
			const { x, y } = heading(chat, lab, arrangement);
			expect(Math.hypot(x, y)).toBeCloseTo(1);
		}
	});

	it('points the other way coming back', () => {
		const there = heading(chat, lab, 'wide');
		const back = heading(lab, chat, 'wide');
		expect(back.x).toBeCloseTo(-there.x);
		expect(back.y).toBeCloseTo(-there.y);
	});

	it('points from the one room’s middle to the other’s', () => {
		const a = chat.wide;
		const b = lab.wide;
		const { x, y } = heading(chat, lab, 'wide');
		expect(Math.sign(x)).toBe(Math.sign(b.x + b.w / 2 - (a.x + a.w / 2)));
		expect(Math.sign(y)).toBe(Math.sign(b.y + b.h / 2 - (a.y + a.h / 2)));
	});
});
