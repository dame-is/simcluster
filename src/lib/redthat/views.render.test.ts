import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import { display } from '#lib/ui/screen.svelte.ts';
import type { Comment, Post } from './community.ts';
import Floor from './Floor.svelte';
import { heatOf } from './layout.ts';
import Ledger from './Ledger.svelte';

/**
 * The markup of the redth.at room's two views, the floor and the ledger,
 * as a wide window and a phone get them. What each lays out is worked out
 * in ./layout.ts, which has its own tests.
 */

const NOW = Date.parse('2026-12-22T12:00:00Z');
const HOUR = 3_600_000;
const tally = (up: number, down = 0) => ({ up, down, score: up - down, mine: null, mineKey: null });

function post(id: string, up: number, hoursAgo: number, more: Partial<Post> = {}): Post {
	return {
		id,
		repo: 'did:plc:ada',
		rkey: id,
		uri: `at://did:plc:ada/at.redth.forum.post/${id}`,
		cid: 'bafy',
		by: { id: 'did:plc:ada', name: 'Ada' },
		at: NOW - hoursAgo * HOUR,
		text: '',
		facets: [],
		tally: tally(up),
		mine: false,
		warnings: [],
		title: `The post called ${id}`,
		embed: null,
		topics: ['ask'],
		comments: 0,
		last: NOW - hoursAgo * HOUR,
		...more
	};
}

const comment = (id: string, by: string, text: string, up: number): Comment => ({
	id,
	repo: by,
	rkey: id,
	uri: `at://${by}/at.redth.forum.comment/${id}`,
	cid: 'bafy',
	by: { id: by, name: by.slice(8) },
	at: NOW - HOUR,
	text,
	facets: [],
	tally: tally(up),
	mine: false,
	warnings: [],
	post: 'one',
	parent: null,
	pictures: []
});

const posts = [
	post('one', 9, 2, { text: 'What the first post says.', comments: 2 }),
	post('two', 4, 5),
	post('hidden', 3, 6, { veil: 'block', by: { id: 'did:plc:gone', name: '' }, title: 'Not shown' })
];
const comments = new Map([
	[
		'one',
		[
			comment('c1', 'did:plc:kai', 'A fair answer.', 1),
			comment('c2', 'did:plc:noor', 'The answer people liked.', 5)
		]
	]
]);
const props = {
	posts,
	comments,
	heat: heatOf(posts, NOW),
	linkTo: (id: string) => `/redthat?post=${id}`,
	vote: () => async () => true
};

/** How many times `part` is in `whole`. */
const times = (whole: string, part: string | RegExp) =>
	whole.match(typeof part === 'string' ? new RegExp(part, 'g') : part)?.length ?? 0;

afterEach(() => {
	display.phone = false;
});

describe('the ledger', () => {
	it('is a table in a wide window, a line to a post under a heading for each column', () => {
		const { body } = render(Ledger, { props });
		expect(times(body, '<th ')).toBe(7);
		for (const heading of [
			'No.',
			'Votes',
			'Post',
			'Topic',
			'Ups and downs',
			'Talking',
			'Last word'
		])
			expect(body).toContain(`>${heading}</th>`);
		expect(times(body, /<tr[ >]/g)).toBe(1 + posts.length);
		expect(body).toContain('href="/redthat?post=one"');
		expect(body).toContain('The post called one');
		expect(body).toMatch(/9 up · 0 down/);
	});

	it('has the arrows on every line of a phone’s list, so a post is voted on without opening it', () => {
		display.phone = true;
		const { body } = render(Ledger, { props });
		expect(body).not.toContain('<table');
		expect(times(body, '<li ')).toBe(posts.length);
		// Up and down for each post the member can see.
		expect(times(body, /Vote “The post called (one|two)” up/g)).toBe(2);
		expect(times(body, /Vote “The post called (one|two)” down/g)).toBe(2);
		expect(body).toContain('No. 1');
	});

	it('leaves a hidden person’s post as a stub, with no title and nothing to vote on', () => {
		for (const phone of [false, true]) {
			display.phone = phone;
			const { body } = render(Ledger, { props });
			expect(body).not.toContain('Not shown');
			expect(body).not.toMatch(/Vote “Not shown”/);
			expect(body).toContain('href="/redthat?post=hidden"');
		}
	});
});

describe('the floor', () => {
	it('in a wide window has a tile to press for each post, the picked post’s card and the plot', () => {
		const { body } = render(Floor, { props: { ...props, onpost: () => {} } });
		expect(times(body, /<button[^>]*class="face/g)).toBe(posts.length);
		expect(times(body, /aria-pressed="true"/g)).toBe(1);
		// The first tile is the largest, and each has a way straight in.
		expect(body).toMatch(/data-tier="lead"[^>]*style="grid-column: span 10; grid-row: span 6;/);
		expect(body).toContain('Open “The post called one”');
		expect(body).toContain('Post something');
		// The card beside it: the picked post, its votes, and the answer people liked best.
		expect(body).toContain('aria-label="The post picked on the floor"');
		expect(body).toContain('What the first post says.');
		expect(body).toContain('Vote “The post called one” up');
		expect(body).toContain('The answer people liked.');
		expect(body).not.toContain('Not shown');
	});

	it('on a phone makes each tile a link, with no card and no plot', () => {
		display.phone = true;
		const { body } = render(Floor, { props: { ...props, onpost: () => {} } });
		expect(times(body, /<a[^>]*class="face/g)).toBe(posts.length);
		expect(body).not.toMatch(/<button[^>]*class="face/);
		expect(body).not.toContain('Post something');
		expect(body).not.toContain('The post picked on the floor');
	});

	it('on a phone has the arrows on each tile, so a post is voted on without opening it', () => {
		display.phone = true;
		const { body } = render(Floor, { props: { ...props, onpost: () => {} } });
		// Up and down for each post the member can see, and no other button.
		expect(times(body, /Vote “The post called (one|two)” up/g)).toBe(2);
		expect(times(body, /Vote “The post called (one|two)” down/g)).toBe(2);
		expect(times(body, '<button')).toBe(4);
		// The score is between the arrows, so the line under the title says the comments.
		expect(body).toContain('>2 comments<');
		expect(body).not.toMatch(/\d points? ·/);
	});

	it('on a phone leaves a hidden person’s post a stub, with its way in and nothing to vote on', () => {
		display.phone = true;
		const { body } = render(Floor, { props: { ...props, onpost: () => {} } });
		expect(body).not.toContain('Not shown');
		expect(body).not.toMatch(/Vote “Not shown”/);
		expect(body).toContain('href="/redthat?post=hidden"');
		expect(times(body, /<span[^>]*class="enter/g)).toBe(1);
	});

	it('in a wide window has the arrows on each tile too, and the way in after them', () => {
		const { body } = render(Floor, { props: { ...props, onpost: () => {} } });
		// A box of arrows on each tile the member can see, and the card's own for the picked post.
		expect(times(body, 'data-boxed')).toBe(2);
		expect(times(body, /Vote “The post called one” up/g)).toBe(2);
		expect(times(body, /Vote “The post called two” up/g)).toBe(1);
		expect(body).not.toMatch(/Vote “Not shown”/);
		// The score is between the arrows, so the line under the title says the comments.
		expect(body).toContain('>2 comments<');
		expect(body).not.toMatch(/\d points? ·/);
		// Each tile is wide enough here to keep its way in, after the arrows. The stub has only that.
		expect(times(body, /<a class="enter [^>]*href=/g)).toBe(posts.length);
		expect(body).toMatch(/data-boxed(?:(?!<\/li>).)*<a class="enter /s);
	});

	it('signs each tile at its foot with whoever posted it, and not a stub', () => {
		for (const phone of [false, true]) {
			display.phone = phone;
			const { body } = render(Floor, { props: { ...props, onpost: () => {} } });
			const signed = body.match(/<span class="by [^>]*>.*?<span class="handle [^>]*>/gs) ?? [];
			// The two posts the member can see: their author's disc, drawn for the eye, and their handle.
			expect(signed).toHaveLength(2);
			for (const by of signed) {
				expect(by).toContain('aria-hidden="true"');
				expect(by).toContain('title="Ada"');
				expect(by).toContain('--s: 22px');
			}
			// Said once for a screen reader too, in the tile's link or button.
			expect(times(body, /<span class="sr-only">Posted by [^<]+\.<\/span>/g)).toBe(2);
			expect(
				times(body, /<(a|button)[^>]*class="face[^>]*>(?:(?!<\/(a|button)>).)*Posted by /gs)
			).toBe(2);
		}
	});

	it('puts whoever is talking in a post after its count of comments, in smaller discs', () => {
		for (const phone of [false, true]) {
			display.phone = phone;
			const { body } = render(Floor, { props: { ...props, onpost: () => {} } });
			// Only the first post has comments, from two people, whoever spoke last first.
			const from = body.indexOf('<span class="talk ');
			const talk = body.slice(from, body.indexOf('<span class="foot ', from));
			expect(from).toBeGreaterThan(0);
			expect(
				body
					.slice(0, from)
					.replace(/<!--.*?-->/g, '')
					.trimEnd()
			).toMatch(/2 comments<\/span>$/);
			expect(times(talk, '--s: 18px')).toBe(2);
			expect(talk).toMatch(/title="kai".*title="noor"/s);
			expect(times(body, /<span class="talk /g)).toBe(1);
			// Nobody talking is at a tile's foot, where its author is.
			expect(body).not.toMatch(/<span class="by [^>]*>(?:(?!<\/li>).)*title="(kai|noor)"/s);
		}
	});
});
