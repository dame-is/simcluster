import { describe, expect, it } from 'vitest';
import {
	between,
	dayOf,
	howOften,
	inCommon,
	listed,
	modesProblem,
	noteProblem,
	onDay,
	openOn,
	postLink,
	readView,
	refused,
	sharing,
	tieOf,
	upFor,
	type Me,
	type View
} from './room.ts';

const DAY = 24 * 60 * 60_000;
/** Thursday 24 December 2026, at noon where the test runs. */
const NOW = new Date(2026, 11, 24, 12).getTime();

const raw = (over: object = {}) => ({
	id: 'i1',
	state: 'your_turn',
	expiresAt: NOW + 2 * DAY,
	createdAt: NOW - DAY,
	interests: [{ yours: 'modular synths', theirs: 'modular synths' }],
	sharedItems: [{ uri: 'at://did:plc:a/app.bsky.feed.post/3k', text: 'A heron' }],
	sharedAuthors: [{ did: 'did:plc:b', handle: 'birds.example' }],
	theirNote: 'I record herons at dawn',
	theirModes: ['call', 'text'],
	opener: '',
	them: null,
	url: 'https://pairwise.social/#/intro/i1',
	...over
});

const answer = (over: object = {}) => ({
	circle: {
		id: 'simcluster',
		name: 'simcluster',
		memberCount: 41,
		cadenceDays: 7,
		nextRoundAt: NOW + 5 * DAY,
		firstRound: false,
		paused: false,
		url: 'https://pairwise.social/'
	},
	me: { note: 'Synths', modes: ['text'], paused: false, ingestState: 'ready' },
	gate: null,
	intros: [raw()],
	...over
});

const WREN = { did: 'did:plc:w', handle: 'wren.example', displayName: 'Wren', avatar: null };

describe('reading what Pairwise answers', () => {
	it('takes in the circle, their place in it and their introductions', () => {
		const view = readView(answer())!;
		expect(view.circle).toEqual({
			members: 41,
			everyDays: 7,
			nextRoundAt: NOW + 5 * DAY,
			firstRound: false,
			paused: false
		});
		expect(view.me).toEqual({ note: 'Synths', modes: ['text'], paused: false, reading: 'ready' });
		expect(view.intros[0]).toMatchObject({
			state: 'your_turn',
			note: 'I record herons at dawn',
			modes: ['text', 'call'],
			authors: ['birds.example'],
			them: null
		});
	});

	it('is nothing for an answer that isn’t a room', () => {
		for (const x of [null, 'no', [], {}, { circle: 'simcluster' }]) expect(readView(x)).toBeNull();
	});

	it('leaves out what isn’t what it should be', () => {
		const view = readView(
			answer({
				me: { note: 7, modes: 'text', ingestState: 'constructor' },
				gate: 'maybe',
				intros: [
					null,
					raw({ id: 'x', state: 'passed' }),
					raw({
						interests: [{ yours: '', theirs: '' }, { yours: 'their note', theirs: 'moss' }, 'moss'],
						sharedItems: [{ uri: 'at://x', text: '' }, 4],
						sharedAuthors: [{}],
						url: 'javascript:alert(1)'
					})
				]
			})
		)!;
		expect(view.me).toEqual({ note: '', modes: [], paused: false, reading: 'coming' });
		expect(view.gate).toBeNull();
		expect(view.intros).toHaveLength(1);
		expect(view.intros[0]).toMatchObject({
			interests: [{ yours: '', theirs: 'moss' }],
			posts: [],
			authors: [],
			url: null
		});
	});

	it('names nobody before both have said yes, whatever it is sent', () => {
		for (const state of ['your_turn', 'waiting', 'ended']) {
			expect(readView(answer({ intros: [raw({ state, them: WREN })] }))!.intros[0].them).toBeNull();
		}
		const [met] = readView(answer({ intros: [raw({ state: 'connected', them: WREN })] }))!.intros;
		expect(met.them).toEqual({
			did: 'did:plc:w',
			handle: 'wren.example',
			name: 'Wren',
			avatar: null
		});
	});

	it('links only to other sites over https', () => {
		const url = (x: string) => readView(answer({ intros: [raw({ url: x })] }))!.intros[0].url;
		expect(url('https://pairwise.social/i')).toBe('https://pairwise.social/i');
		expect(url('/settings')).toBeNull();
		expect(url('http://pairwise.social/i')).toBeNull();
	});
});

describe('what the room opens on', () => {
	const open = (...intros: object[]) => openOn(readView(answer({ intros }))!, NOW)?.id;

	it('is one to answer, then one they wait on, then someone they have just met', () => {
		const met = raw({ id: 'met', state: 'connected', them: WREN, createdAt: NOW - DAY });
		const waits = raw({ id: 'waits', state: 'waiting', createdAt: NOW - 2 * DAY });
		const asks = raw({ id: 'asks', createdAt: NOW - 3 * DAY });
		expect(open(met, waits, asks)).toBe('asks');
		expect(open(met, waits)).toBe('waits');
		expect(open(met)).toBe('met');
	});

	it('is nothing once that is over: a pass, one that ran out, or someone met a while ago', () => {
		expect(open()).toBeUndefined();
		expect(open(raw({ state: 'ended' }))).toBeUndefined();
		expect(open(raw({ state: 'connected', them: WREN, createdAt: NOW - 8 * DAY }))).toBeUndefined();
		// The round after they met someone came to nothing: that is the newest, and it is closed.
		expect(
			open(
				raw({ id: 'new', state: 'ended', createdAt: NOW - DAY }),
				raw({ id: 'met', state: 'connected', them: WREN, createdAt: NOW - 2 * DAY })
			)
		).toBeUndefined();
	});
});

describe('days', () => {
	it('are named within the week, and dated past it', () => {
		expect(dayOf(NOW + 1000, NOW)).toBe('today');
		expect(dayOf(NOW + DAY, NOW)).toBe('tomorrow');
		expect(dayOf(NOW + 5 * DAY, NOW, 'en-GB')).toBe('Tuesday');
		expect(dayOf(NOW + 7 * DAY, NOW, 'en-GB')).toBe('31 December');
		expect(onDay(NOW + 5 * DAY, NOW, 'en-GB')).toBe('on Tuesday');
		expect(onDay(NOW + DAY, NOW)).toBe('tomorrow');
	});

	it('say how often in weeks where they can', () => {
		expect([1, 7, 14, 10].map(howOften)).toEqual([
			'every day',
			'every week',
			'every 2 weeks',
			'every 10 days'
		]);
	});
});

describe('what two people have in common', () => {
	const none = { interests: [], posts: [], authors: [] };

	it('is said once where they word it the same, and for each where they don’t', () => {
		const interests = [
			{ yours: 'modular synths', theirs: 'Modular synths' },
			{ yours: 'city birding', theirs: 'shorebirds' },
			{ yours: '', theirs: 'fermenting things' }
		];
		expect(sharing({ interests })).toBe('Someone here shares three of your things');
		expect(inCommon({ ...none, interests })).toBe(
			'Modular synths and fermenting things. Your city birding, and their shorebirds.'
		);
		expect(interests.map(tieOf)).toEqual(['Modular synths', 'City birding', 'Fermenting things']);
	});

	it('doesn’t give both sides when they differ only by a space or a hyphen', () => {
		const interests = [{ yours: 'bird watching', theirs: 'Birdwatching' }];
		expect(inCommon({ ...none, interests })).toBe('Bird watching.');
	});

	it('takes in the posts and the accounts', () => {
		expect(
			inCommon({
				...none,
				authors: ['a.example', 'b.example'],
				posts: [{ uri: 'at://x', text: 'x' }]
			})
		).toBe(
			'You both keep up with @a.example and @b.example. You’ve liked some of the same posts, too.'
		);
	});

	it('still says something with nothing to go on', () => {
		expect(sharing(none)).toBe('There’s someone here to meet');
		expect(inCommon(none)).toBe('Pairwise put you together from what you both like and post.');
		expect(inCommon({ ...none, posts: [{ uri: 'at://x', text: 'x' }] })).toBe(
			'You’ve liked some of the same posts.'
		);
	});

	it('is listed as people say it', () => {
		expect(listed([])).toBe('');
		expect(listed(['a'])).toBe('a');
		expect(listed(['a', 'b', 'c'])).toBe('a, b and c');
		expect(upFor(['in_person', 'text'])).toBe('messages or meeting in person');
	});
});

describe('between introductions', () => {
	const at = (circle: object = {}, me: object = {}) => {
		const view = readView(
			answer({ circle: { ...answer().circle, ...circle }, me: { ...answer().me, ...me } })
		) as View & { me: Me };
		return between(view, NOW, 'en-GB');
	};

	it('says when the next round is', () => {
		const [title, line] = at();
		expect(title).toBe('The next introductions are on Tuesday');
		expect(line).toMatch(/^29 December, about 12:00/);
		expect(at({ firstRound: true })[0]).toBe('The first introductions are on Tuesday');
		expect(at({ nextRoundAt: NOW - 1 })[0]).toBe('Introductions are being made now');
	});

	it('says why there will be none', () => {
		expect(at({}, { paused: true })[0]).toBe('You’re sitting out');
		expect(at({ paused: true })[0]).toBe('Introductions are on hold');
		expect(at({}, { ingestState: 'too_quiet' })[0]).toBe('Not enough to go on yet');
	});

	it('says when Pairwise is still reading, or couldn’t', () => {
		expect(at({}, { ingestState: 'new' })[1]).toMatch(/still reading/);
		expect(at({}, { ingestState: 'error' })[1]).toMatch(/couldn’t read/);
		expect(at()[1]).not.toMatch(/reading|read/);
	});
});

describe('a note', () => {
	it('is up to 300 characters as a reader counts them, and may be empty', () => {
		expect(noteProblem('')).toBeNull();
		expect(noteProblem('👩🏽‍🚀'.repeat(300))).toBeNull();
		expect(noteProblem('a'.repeat(302))).toBe(
			'That is 2 too long. A note is up to 300 characters.'
		);
	});
});

describe('the ways to meet', () => {
	it('are one at least', () => {
		expect(modesProblem(['call'])).toBeNull();
		expect(modesProblem([])).toBe('Pick at least one thing you’re up for.');
	});
});

describe('links to what they both liked', () => {
	it('is there for a Bluesky post and nothing else', () => {
		expect(postLink('at://did:plc:abc/app.bsky.feed.post/3kxyz')).toBe(
			'https://bsky.app/profile/did:plc:abc/post/3kxyz'
		);
		for (const uri of [
			'at://did:plc:abc/app.bsky.feed.generator/art',
			'at://did:plc:abc/app.bsky.feed.post/3k/../../x',
			'https://example.com',
			''
		]) {
			expect(postLink(uri)).toBeNull();
		}
	});
});

describe('a refusal', () => {
	it('is put in words, whatever its name', () => {
		expect(refused('NoteRejected')).toMatch(/another way/);
		for (const name of ['SomethingNew', 'toString', null, undefined]) {
			expect(refused(name)).toMatch(/didn’t answer as it should/);
		}
	});
});
