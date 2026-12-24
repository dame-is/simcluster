import { describe, expect, it } from 'vitest';
import { NO_POWERS, type Subject } from '#lib/atproto/moderation.ts';
import {
	findMembers,
	partOf,
	partSearch,
	partsFor,
	queueFacts,
	sortQueue,
	tally
} from './backroom.ts';

/** The back room's parts, its queue in two, and finding a member. */

const MIN = 60_000;
const NOW = Date.parse('2026-12-24T12:00:00.000Z');

const subject = (reports: number, came = 0, changed = came): Subject => ({
	subject: `did:plc:${reports}${came}${changed}`,
	status: 'open',
	reports,
	tags: [],
	created: NOW - came * MIN,
	updated: NOW - changed * MIN
});

describe('partsFor', () => {
	const ids = (powers: Partial<typeof NO_POWERS>) =>
		partsFor({ ...NO_POWERS, ...powers }).map((part) => part.id);

	it('gives an admin every part, reports first', () => {
		expect(ids({ hide: true, read: true, resolve: true, eject: true })).toEqual([
			'reports',
			'hidden',
			'pinned',
			'members'
		]);
	});

	it('leaves out the reports for someone who can’t read them, and the members for someone who can’t put one out', () => {
		expect(ids({ hide: true })).toEqual(['hidden', 'pinned']);
		expect(ids({ read: true, resolve: true })).toEqual(['reports', 'hidden', 'pinned']);
		expect(ids({ eject: true })).toEqual(['hidden', 'pinned', 'members']);
	});
});

describe('partOf and partSearch', () => {
	const all = partsFor({ hide: true, read: true, resolve: true, eject: true });
	const some = partsFor({ ...NO_POWERS, hide: true });

	it('opens the first part where the address names none', () => {
		expect(partOf('', all)).toBe('reports');
		expect(partOf('', some)).toBe('hidden');
		expect(partOf('', [])).toBeNull();
	});

	it('opens the part the address names', () => {
		expect(partOf('?show=members', all)).toBe('members');
		expect(partOf('?other=1&show=pinned', all)).toBe('pinned');
	});

	it('falls back to the first for a part that isn’t theirs, or isn’t one', () => {
		expect(partOf('?show=members', some)).toBe('hidden');
		expect(partOf('?show=everything', all)).toBe('reports');
	});

	it('gives the first part the back room’s own address', () => {
		expect(partSearch('reports', all)).toBe('');
		expect(partSearch('members', all)).toBe('?show=members');
		expect(partSearch('hidden', some)).toBe('');
		expect(partOf(partSearch('pinned', some), some)).toBe('pinned');
	});
});

describe('sortQueue', () => {
	it('keeps what nobody reported apart, each list in the host’s order', () => {
		const queue = [subject(0, 5), subject(2, 4), subject(0, 3), subject(1, 2)];
		const { reported, unreported } = sortQueue(queue);
		expect(reported).toEqual([queue[1], queue[3]]);
		expect(unreported).toEqual([queue[0], queue[2]]);
	});

	it('has nothing in either for an empty queue', () => {
		expect(sortQueue([])).toEqual({ reported: [], unreported: [] });
	});
});

describe('tally', () => {
	it('says a count, and that there are more where the list goes on', () => {
		expect(tally(0)).toBe('0');
		expect(tally(3)).toBe('3');
		expect(tally(50, true)).toBe('50+');
	});
});

describe('queueFacts', () => {
	it('says how many reports, when it came in and when it last changed', () => {
		expect(queueFacts(subject(3, 44, 12), NOW)).toEqual([
			'3 reports',
			'came in 44 min ago',
			'last change 12 min ago'
		]);
	});

	it('leaves the last change out where nothing has happened since, or it reads the same', () => {
		expect(queueFacts(subject(1, 180), NOW)).toEqual(['1 report', 'came in 3 h ago']);
		expect(queueFacts(subject(1, 185, 175), NOW)).toEqual(['1 report', 'came in 3 h ago']);
	});

	it('says so when nobody reported it', () => {
		expect(queueFacts(subject(0, 60 * 26, 60 * 22), NOW)).toEqual([
			'Nobody has reported it',
			'came in yesterday',
			'last change 22 h ago'
		]);
	});
});

describe('findMembers', () => {
	const members = [
		{ did: 'did:plc:b', handle: 'bo.example.com', name: 'Bo' },
		{ did: 'did:plc:a', handle: 'ada.bsky.social', name: 'ada 🌿' },
		{ did: 'did:plc:n', name: 'did:plc:nohandle00…' },
		{ did: 'did:plc:z', handle: 'zoe.example.com', name: 'Zoë' }
	];
	const names = (typed: string) => findMembers(members, typed).map((member) => member.name);

	it('lists everyone by name with nothing typed, whatever the case', () => {
		expect(names('')).toEqual(['ada 🌿', 'Bo', 'did:plc:nohandle00…', 'Zoë']);
		expect(names('   ')).toHaveLength(4);
	});

	it('finds by name or by handle, with the @ or without', () => {
		expect(names('BO')).toEqual(['Bo']);
		expect(names('bsky')).toEqual(['ada 🌿']);
		expect(names('@zoe')).toEqual(['Zoë']);
		expect(names('example')).toEqual(['Bo', 'Zoë']);
	});

	it('finds nobody for what nobody has', () => {
		expect(names('nobody at all')).toEqual([]);
	});

	it('leaves the list it was given as it was', () => {
		findMembers(members, '');
		expect(members[0].name).toBe('Bo');
	});
});
