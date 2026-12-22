import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anchorOf } from '../forum/tree.ts';
import { answerHref, lineHref } from '../talk/spots.ts';
import {
	KEEP,
	addressOf,
	arrive,
	backFrom,
	leave,
	lookOf,
	placeOf,
	recentFrom,
	titleIn,
	trailFrom,
	type Stop
} from './trail.ts';

/* A pretend router, for the trail this tab keeps (trail.svelte.ts). */
const page = vi.hoisted(() => ({ url: new URL('https://simcluster.net/forum?thread=1') }));
const router = vi.hoisted(() => ({
	leave: (_: { from: { url: URL } }) => {},
	reach: (_: { to: { url: URL } }) => {}
}));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	beforeNavigate: (heard: typeof router.leave) => (router.leave = heard),
	afterNavigate: (heard: typeof router.reach) => (router.reach = heard)
}));

/** The trail after visiting each address in turn, leaving each at the top of its page. */
const walk = (...hrefs: string[]): Stop[] =>
	hrefs.reduce<Stop[]>((trail, href) => arrive(trail, href), []);

describe('placeOf', () => {
	it('names Home, rooms, rooms inside rooms and pages by their front page', () => {
		expect(placeOf('/')).toBe('/');
		expect(placeOf('/forum')).toBe('/forum');
		expect(placeOf('/arcade/circle')).toBe('/arcade');
		expect(placeOf('/directory/someone.example')).toBe('/directory');
		expect(placeOf('/landmarks')).toBe('/landmarks');
		expect(placeOf('/landmarks/museum')).toBe('/landmarks/museum');
		expect(placeOf('/settings')).toBe('/settings');
		expect(placeOf('/about')).toBe('/about');
		expect(placeOf('/group')).toBe('/group');
	});

	it('has no place for a page that is only passed through', () => {
		expect(placeOf('/oauth/callback')).toBeNull();
		expect(placeOf('/nowhere')).toBeNull();
	});
});

describe('arrive and leave', () => {
	it('puts the newest place first, once', () => {
		const trail = walk('/', '/forum', '/chat', '/forum?thread=abc');
		expect(trail.map((stop) => stop.at)).toEqual(['/forum', '/chat', '/']);
		expect(trail[0].href).toBe('/forum?thread=abc');
	});

	it('remembers the address last open in a place, and how far down it was', () => {
		let trail = walk('/forum', '/forum?thread=abc');
		trail = leave(trail, '/forum?thread=abc', 840.4, 'Where should we meet?');
		trail = arrive(trail, '/chat');
		expect(trail[1]).toEqual({
			at: '/forum',
			href: '/forum?thread=abc',
			y: 840,
			title: 'Where should we meet?'
		});
	});

	it('keeps how far down a page was only when that very page is come back to', () => {
		let trail = leave(walk('/forum?thread=abc'), '/forum?thread=abc', 500);
		expect(arrive(trail, '/forum?thread=abc')[0].y).toBe(500);
		trail = arrive(trail, '/forum?thread=xyz');
		expect(trail[0]).toEqual({ at: '/forum', href: '/forum?thread=xyz' });
	});

	it('forgets a scroll of nothing and a title that is not there', () => {
		const trail = leave(walk('/chat'), '/chat', 0, undefined);
		expect(trail[0]).toEqual({ at: '/chat', href: '/chat' });
	});

	it('leaves off a fragment that only says what to land on, and keeps any other', () => {
		expect(addressOf(lineHref('did:plc:abc/3k2'))).toBe('/chat');
		expect(addressOf(`/forum?thread=abc#${anchorOf('did:plc:abc/3k2')}`)).toBe('/forum?thread=abc');
		expect(addressOf(answerHref('rabbit-hole', 'did:plc:abc/rabbit-hole'))).toBe(
			'/icebreakers?q=rabbit-hole'
		);
		expect(addressOf('/map#graph')).toBe('/map#graph');
		expect(addressOf('/forum?thread=abc')).toBe('/forum?thread=abc');
		let trail = walk(`/forum?thread=abc#${anchorOf('x')}`);
		expect(trail[0].href).toBe('/forum?thread=abc');
		trail = leave(trail, `/forum?thread=abc#${anchorOf('x')}`, 900);
		expect(trail[0]).toEqual({ at: '/forum', href: '/forum?thread=abc', y: 900 });
	});

	it('passes over a page that is not a place', () => {
		const trail = walk('/chat', '/oauth/callback?code=x');
		expect(trail.map((stop) => stop.at)).toEqual(['/chat']);
	});

	it('keeps only so many places', () => {
		const rooms = [
			'/chat',
			'/feed',
			'/forum',
			'/map',
			'/landmarks',
			'/arcade',
			'/polls',
			'/directory'
		];
		const trail = walk(...rooms, '/whiteboard', '/rainshare');
		expect(trail).toHaveLength(KEEP);
		expect(trail[0].at).toBe('/rainshare');
		expect(trail.some((stop) => stop.at === '/chat')).toBe(false);
	});
});

describe('backFrom', () => {
	it('has nowhere to go in a tab that has been nowhere else', () => {
		expect(backFrom([], '/chat')).toBeNull();
		expect(backFrom(walk('/chat'), '/chat')).toBeNull();
	});

	it('goes to the place before this one, at the address it was left at', () => {
		const trail = walk('/forum?thread=abc', '/chat');
		expect(backFrom(trail, '/chat')?.href).toBe('/forum?thread=abc');
	});

	it('comes back again with the same press', () => {
		let trail = walk('/forum?thread=abc', '/chat');
		const back = backFrom(trail, '/chat')!;
		trail = arrive(trail, back.href);
		expect(backFrom(trail, '/forum')?.at).toBe('/chat');
	});

	it('passes over Home, which the way up reaches anyway', () => {
		const trail = walk('/forum', '/', '/chat');
		expect(backFrom(trail, '/chat')?.at).toBe('/forum');
		// And the toggle still holds from the forum.
		expect(backFrom(arrive(trail, '/forum'), '/forum')?.at).toBe('/chat');
	});

	it('goes to Home when there is nowhere else', () => {
		expect(backFrom(walk('/', '/chat'), '/chat')?.at).toBe('/');
	});

	it('goes from Home to the last room', () => {
		expect(backFrom(walk('/forum', '/chat', '/'), '/')?.at).toBe('/chat');
	});

	it('passes over the room a room inside a room is in', () => {
		const trail = walk('/chat', '/landmarks', '/landmarks/museum?piece=3');
		expect(backFrom(trail, '/landmarks/museum')?.at).toBe('/chat');
	});

	it('goes between two rooms inside the same room', () => {
		const trail = walk('/landmarks/top-chicken', '/landmarks/museum');
		expect(backFrom(trail, '/landmarks/museum')?.at).toBe('/landmarks/top-chicken');
	});

	it('goes back from a page that is not a place to the last place', () => {
		expect(backFrom(walk('/chat'), '/oauth/callback')?.at).toBe('/chat');
	});
});

describe('recentFrom', () => {
	it('lists everywhere else this tab has been, newest first', () => {
		const trail = walk('/map', '/forum', '/', '/polls', '/chat');
		expect(recentFrom(trail, '/chat').map((stop) => stop.at)).toEqual(['/polls', '/forum', '/map']);
	});

	it('starts with where going back goes', () => {
		const trail = walk('/chat', '/landmarks', '/forum?thread=abc', '/landmarks/museum');
		expect(recentFrom(trail, '/landmarks/museum')[0]).toEqual(backFrom(trail, '/landmarks/museum'));
	});

	it('leaves out the places the way up reaches', () => {
		expect(recentFrom(walk('/', '/chat'), '/chat')).toEqual([]);
		const trail = walk('/chat', '/landmarks', '/landmarks/museum');
		expect(recentFrom(trail, '/landmarks/museum').map((stop) => stop.at)).toEqual(['/chat']);
		// From Landmarks' own front, the museum is not above it.
		expect(recentFrom(trail, '/landmarks').map((stop) => stop.at)).toEqual([
			'/landmarks/museum',
			'/chat'
		]);
	});

	it('lists no more than it is asked for', () => {
		const trail = walk('/map', '/forum', '/arcade', '/polls', '/feed', '/chat');
		expect(recentFrom(trail, '/chat', 3)).toHaveLength(3);
	});
});

describe('lookOf', () => {
	it('gives a place its name and its ink', () => {
		expect(lookOf('/forum')).toEqual({ name: 'Forum', color: 'var(--room-redthat)' });
		expect(lookOf('/landmarks/museum')).toEqual({ name: 'Museum', color: 'var(--data-1)' });
		expect(lookOf('/settings')).toEqual({ name: 'Settings', color: undefined });
		expect(lookOf('/').name).toBe('Home');
	});
});

describe('titleIn', () => {
	it('keeps what a page calls itself when it says more than its place’s name', () => {
		expect(titleIn('Where should we meet? · simcluster.net', '/forum')).toBe(
			'Where should we meet?'
		);
		expect(titleIn('Forum · simcluster.net', '/forum')).toBeUndefined();
		expect(titleIn('simcluster.net', '/')).toBeUndefined();
		expect(titleIn('', '/chat')).toBeUndefined();
	});

	it('shortens a very long one', () => {
		const long = `${'a'.repeat(200)} · simcluster.net`;
		expect(titleIn(long, '/forum')).toHaveLength(120);
	});
});

describe('trailFrom', () => {
	it('reads back a trail that was kept', () => {
		const trail = leave(walk('/forum?thread=abc', '/chat'), '/chat', 30, 'Chat');
		expect(trailFrom(JSON.parse(JSON.stringify(trail)))).toEqual(trail);
	});

	it('leaves out anything that is not a stop on this site', () => {
		expect(trailFrom(null)).toEqual([]);
		expect(trailFrom({ at: '/chat' })).toEqual([]);
		expect(
			trailFrom([
				{ at: '/chat', href: '//elsewhere.example/chat' },
				{ at: '/chat', href: 'https://elsewhere.example/chat' },
				{ at: '/forum', href: '/chat' },
				{ at: '/oauth/callback', href: '/oauth/callback' },
				{ at: '/map', href: '/map', y: 'far', title: 4 },
				{ at: '/map', href: '/map?again' },
				'chat'
			])
		).toEqual([{ at: '/map', href: '/map' }]);
	});
});

describe('whose the trail is', () => {
	let kept: Record<string, string>;
	beforeEach(() => {
		vi.resetModules();
		kept = {};
		vi.stubGlobal('sessionStorage', {
			getItem: (key: string) => kept[key] ?? null,
			setItem: (key: string, value: string) => (kept[key] = value),
			removeItem: (key: string) => delete kept[key]
		});
		vi.stubGlobal('window', { scrollY: 0 });
		vi.stubGlobal('document', { title: 'A thread · simcluster.net' });
	});
	afterEach(() => vi.unstubAllGlobals());

	/** The page opened in this tab, or opened again. */
	async function open(path: string) {
		vi.resetModules();
		const { trail } = await import('./trail.svelte.ts');
		page.url = new URL(path, 'https://simcluster.net');
		trail.follow();
		router.reach({ to: { url: page.url } });
		return trail;
	}
	function go(path: string) {
		router.leave({ from: { url: page.url } });
		page.url = new URL(path, 'https://simcluster.net');
		router.reach({ to: { url: page.url } });
	}

	it('forgets all but where the tab is when they sign out, on the page and in its storage', async () => {
		const trail = await open('/forum?thread=1');
		trail.keepFor('did:plc:ann');
		go('/chat');
		expect(trail.recent().map((stop) => stop.title)).toEqual(['A thread']);
		trail.keepFor(null);
		expect(trail.stops).toEqual([{ at: '/chat', href: '/chat' }]);
		expect(JSON.stringify(kept)).not.toContain('A thread');
	});

	it('forgets it when the page opens again and they are no longer signed in', async () => {
		(await open('/forum?thread=1')).keepFor('did:plc:ann');
		go('/chat');
		for (const who of [null, 'did:plc:bo']) {
			const was = { ...kept };
			const trail = await open('/chat');
			trail.keepFor(who);
			expect(trail.stops).toEqual([{ at: '/chat', href: '/chat' }]);
			kept = was;
		}
	});

	it('keeps it when the page opens again and they still are', async () => {
		(await open('/forum?thread=1')).keepFor('did:plc:ann');
		go('/chat');
		const trail = await open('/chat');
		trail.keepFor('did:plc:ann');
		expect(trail.recent().map((stop) => stop.title)).toEqual(['A thread']);
	});

	it('keeps what they looked at before they signed in', async () => {
		const trail = await open('/forum?thread=1');
		trail.keepFor(null);
		go('/chat');
		trail.keepFor('did:plc:ann');
		expect(trail.recent().map((stop) => stop.title)).toEqual(['A thread']);
	});
});
