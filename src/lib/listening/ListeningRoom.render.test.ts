import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { display } from '#lib/ui/screen.svelte.ts';
import { listening } from './listening.svelte.ts';
import ListeningRoom from './ListeningRoom.svelte';

/** What the listening room says when it couldn’t start, and when it has read that nobody played anything. */

const room = () => render(ListeningRoom).body;

beforeEach(() => {
	listening.problem = null;
	listening.tracks = null;
});

afterEach(() => vi.restoreAllMocks());

describe('ListeningRoom', () => {
	it.each([false, true])('shows only the failure when it couldn’t start (phone: %s)', (phone) => {
		vi.spyOn(display, 'phone', 'get').mockReturnValue(phone);
		listening.reading = 'failed';
		listening.problem = 'The relay couldn’t be reached.';
		const body = room();
		expect(body).toContain('The relay couldn’t be reached.');
		expect(body).toContain('Try again');
		expect(body).not.toContain('Nobody here is playing anything');
		expect(body).not.toContain('Nothing played');
		expect(body).not.toContain('on plyr.fm</h3>');
		expect(body).not.toContain('Films people here have watched');
		expect(body).not.toContain('class="bone');
	});

	it('says that nobody is playing anything once it has read so', () => {
		listening.reading = 'done';
		listening.tracks = [];
		const body = room();
		expect(body).toContain('Nobody here is playing anything');
		expect(body).toContain('Nothing played yet today');
		expect(body).toContain('on plyr.fm</h3>');
	});

	it('has its shelf of films on a day nobody played anything', () => {
		listening.reading = 'done';
		expect(room()).toContain('Films people here have watched');
	});

	it('leaves the films until the music has taken its place', () => {
		listening.reading = 'lists';
		expect(room()).not.toContain('Films people here have watched');
	});
});
