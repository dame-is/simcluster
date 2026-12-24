import { describe, expect, it } from 'vitest';
import { PROMPTS, promptOfDay } from './data/prompts.ts';
import { HOME_NAME, placeFor, shortNameOf } from './place.ts';

const NOW = Date.UTC(2026, 11, 20, 12);

describe('placeFor', () => {
	it('puts nothing above Home', () => {
		expect(placeFor('/')).toEqual({ room: null, name: HOME_NAME, up: null });
	});

	it('puts Home above every room', () => {
		for (const path of [
			'/chat',
			'/forum',
			'/polls',
			'/map',
			'/arcade',
			'/icebreakers',
			'/directory',
			'/create',
			'/landmarks'
		]) {
			const place = placeFor(path);
			expect(place.room?.path, path).toBe(path);
			expect(place.name).toBe(place.room?.name);
			expect(place.up, path).toEqual({ href: '/', label: HOME_NAME });
		}
	});

	it('puts the room that holds it above a room inside another, at its new address and its old', () => {
		for (const path of ['/create/whiteboard', '/whiteboard']) {
			const place = placeFor(path);
			expect(place.room?.id, path).toBe('whiteboard');
			expect(place.sub, path).toBeUndefined();
			expect(place.name).toBe('Whiteboard');
			expect(place.up, path).toEqual({ href: '/create', label: 'Create' });
		}
		expect(placeFor('/create/music')).toMatchObject({
			room: { id: 'create' },
			sub: { id: 'music' },
			name: 'Music',
			up: { href: '/create', label: 'Create' }
		});
	});

	it('puts Home above the pages that are not rooms', () => {
		expect(placeFor('/group')).toEqual({
			room: null,
			name: 'The group',
			up: { href: '/', label: HOME_NAME }
		});
		expect(placeFor('/about').name).toBe('About');
		expect(placeFor('/settings')).toEqual({
			room: null,
			name: 'Settings',
			up: { href: '/', label: HOME_NAME }
		});
		expect(placeFor('/backroom').name).toBe('Back room');
		expect(placeFor('/settings/shortcuts')).toEqual({
			room: null,
			name: 'Keyboard shortcuts',
			up: { href: '/settings', label: 'Settings' }
		});
		expect(placeFor('/settings/rooms')).toEqual({
			room: null,
			name: 'Rooms',
			up: { href: '/settings', label: 'Settings' }
		});
		expect(placeFor('/oauth/callback').up?.href).toBe('/');
	});

	it('goes up to the room from what is open inside it', () => {
		expect(placeFor('/forum', '?thread=abc').up).toEqual({ href: '/forum', label: 'All threads' });
		expect(placeFor('/polls', '?poll=did:plc:abc/3k2').up).toEqual({
			href: '/polls',
			label: 'All polls'
		});
		expect(placeFor('/feed', '?post=did:plc:abc/3k2').up).toEqual({
			href: '/feed',
			label: 'The feed'
		});
		expect(placeFor('/feed').up).toEqual({ href: '/', label: 'Home' });
		expect(placeFor('/arcade/circle').up).toEqual({ href: '/arcade', label: 'All games' });
		expect(placeFor('/directory/someone.example').up).toEqual({
			href: '/directory',
			label: 'Everyone'
		});
		expect(placeFor('/map/crossings').up).toEqual({ href: '/map', label: 'The map' });
		expect(placeFor('/rainshare', '?ask=did:plc:abc/3k2').up).toEqual({
			href: '/rainshare',
			label: 'Everything asked'
		});
		expect(placeFor('/rainshare', '?suggest').up).toEqual({ href: '/', label: 'Home' });
		expect(placeFor('/photos', '?album=did:plc:abc/3k2').up).toEqual({
			href: '/photos',
			label: 'Every album'
		});
		expect(placeFor('/photos').up).toEqual({ href: '/', label: 'Home' });
		expect(placeFor('/map').up).toEqual({ href: '/', label: 'Home' });
	});

	it('still names the room when something inside it is open', () => {
		expect(placeFor('/arcade/reaction').name).toBe('Arcade');
		expect(placeFor('/forum', '?thread=abc').room?.id).toBe('forum');
	});

	it('treats an earlier icebreaker as a level down, and today’s as the room itself', () => {
		const today = promptOfDay(NOW);
		const earlier = PROMPTS.find((p) => p.id !== today.id)!;
		expect(placeFor('/icebreakers', `?q=${earlier.id}`, NOW).up).toEqual({
			href: '/icebreakers',
			label: 'Today’s question'
		});
		expect(placeFor('/icebreakers', `?q=${today.id}`, NOW).up?.href).toBe('/');
		expect(placeFor('/icebreakers', '', NOW).up?.href).toBe('/');
	});

	it('takes today’s icebreaker from the rooms when they say which it is', () => {
		const theirs = 'did:plc:bo/3lcbo2222222a';
		expect(placeFor('/icebreakers', `?q=${theirs}`, NOW, theirs).up?.href).toBe('/');
		expect(placeFor('/icebreakers', `?q=${promptOfDay(NOW).id}`, NOW, theirs).up?.href).toBe(
			'/icebreakers'
		);
	});

	it('does not read the map’s picked account as a level down', () => {
		expect(placeFor('/map', '?account=someone.example').up?.href).toBe('/');
	});

	it('puts a room inside a room under the room that holds it', () => {
		const place = placeFor('/landmarks/top-chicken');
		expect(place.room?.id).toBe('landmarks');
		expect(place.sub?.id).toBe('top-chicken');
		expect(place.name).toBe('Top Chicken');
		expect(place.up).toEqual({ href: '/landmarks', label: 'Landmarks' });
	});

	it('goes up to a room inside a room from what is open in it', () => {
		expect(placeFor('/landmarks/museum', '?piece=abc').up).toEqual({
			href: '/landmarks/museum',
			label: 'The museum'
		});
		expect(placeFor('/landmarks/museum', '?artist=someone.example').up?.href).toBe(
			'/landmarks/museum'
		);
		expect(placeFor('/landmarks/bisk', '?site=pancakeart').up).toEqual({
			href: '/landmarks/bisk',
			label: 'All sites'
		});
		expect(placeFor('/landmarks/museum', '?gallery=1-2026-03').up?.href).toBe('/landmarks/museum');
		expect(placeFor('/landmarks/museum', '?wing=2').up?.href).toBe('/landmarks');
		expect(placeFor('/landmarks/museum/').name).toBe('Museum');
	});

	it('ignores a trailing slash', () => {
		expect(placeFor('/forum/').up?.href).toBe('/');
		expect(placeFor('/arcade/circle/').up?.href).toBe('/arcade');
	});
});

describe('shortNameOf', () => {
	it('calls a room by its shorter name where it has one', () => {
		expect(shortNameOf(placeFor('/listening'))).toBe('Listening');
		expect(placeFor('/listening').name).toBe('Listening room');
	});

	it('leaves a room with no shorter name as it is', () => {
		expect(shortNameOf(placeFor('/chat'))).toBe('Chat');
		expect(shortNameOf(placeFor('/icebreakers'))).toBe('Icebreakers');
	});

	it('keeps the name of a room inside a room, a page that is not a room, and Home', () => {
		expect(shortNameOf(placeFor('/landmarks/top-chicken'))).toBe('Top Chicken');
		expect(shortNameOf(placeFor('/notifications'))).toBe('Notifications');
		expect(shortNameOf(placeFor('/'))).toBe(HOME_NAME);
	});
});
