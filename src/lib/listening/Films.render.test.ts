import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Films from './Films.svelte';
import type { FilmRow, Watcher } from './films.ts';
import { films } from './films.svelte.ts';
import { titles } from './titles.svelte.ts';

/** What the shelf of films says of a film, and of having none. */

const watcher = (over: Partial<Watcher> = {}): Watcher => ({
	did: 'did:plc:ada',
	day: '2019-03-01',
	at: 0,
	rating: 7,
	liked: true,
	rewatch: false,
	reviewed: false,
	...over
});

const show = (rows: FilmRow[]) => {
	vi.spyOn(films, 'rows', 'get').mockReturnValue(rows);
	return render(Films).body;
};

beforeEach(() => {
	films.reading = 'done';
	vi.spyOn(titles, 'of').mockReturnValue('Magnolia');
});

afterEach(() => {
	vi.restoreAllMocks();
	films.reading = 'idle';
});

describe('Films', () => {
	it('names a film, links to it, and says what someone thought of it', () => {
		const body = show([{ film: 334, watchers: [watcher()] }]);
		expect(body).toContain('Magnolia');
		expect(body).toContain('href="https://cinebluster.com/film/334"');
		expect(body).toContain('★★★½');
		expect(body).toContain('aria-label="3.5 out of 5 stars"');
		expect(body).toContain('aria-label="Likes it"');
		expect(body).toContain('Mar 1, 2019');
		expect(body).not.toContain('Rewatch');
		expect(body).not.toContain('Review');
	});

	it('says that there is a review, and that it was a rewatch', () => {
		const body = show([{ film: 334, watchers: [watcher({ reviewed: true, rewatch: true })] }]);
		expect(body).toContain('Rewatch');
		expect(body).toContain('Review<');
	});

	it('still shows a film whose title can’t be had', () => {
		vi.spyOn(titles, 'of').mockReturnValue(null);
		const body = show([{ film: 334, watchers: [watcher()] }]);
		expect(body).toContain('A film on Cinebluster');
		expect(body).toContain('★★★½');
	});

	it('puts a title in as text, whatever is in it', () => {
		vi.spyOn(titles, 'of').mockReturnValue('<img src=x onerror=alert(1)>');
		expect(show([{ film: 334, watchers: [watcher()] }])).not.toContain('<img src=x');
	});

	it('names three of a film’s people and counts the rest', () => {
		const watchers = ['a', 'b', 'c', 'd', 'e'].map((x) => watcher({ did: `did:plc:${x}` }));
		const body = show([{ film: 334, watchers }]);
		expect(body).toContain('and 2 more');
		expect(body).toContain('diaries of 5 people');
	});

	it('opens on eight and offers the rest', () => {
		const rows = Array.from({ length: 11 }, (_, i) => ({ film: i + 1, watchers: [watcher()] }));
		const body = show(rows);
		expect(body.match(/<p class="title/g)).toHaveLength(8);
		expect(body).toContain('Show more (3 left)');
	});

	it('says when there are none, when it couldn’t read them, and when some are missing', () => {
		expect(show([])).toContain('There are no films to show here yet.');
		vi.spyOn(films, 'trouble', 'get').mockReturnValue(true);
		const some = show([{ film: 1, watchers: [watcher()] }]);
		expect(some).toContain('Some couldn’t be read.');
		expect(some).toContain('Try again');
		const body = show([]);
		expect(body).toContain('Try again');
		expect(body).not.toContain('There are no films');
	});

	it('shows bones, and not that there are none, while it reads', () => {
		films.reading = 'reading';
		const body = show([]);
		expect(body).toContain('class="bones');
		expect(body).not.toContain('There are no films');
	});
});
