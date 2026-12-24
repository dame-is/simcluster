import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { group } from '#lib/atproto/group.svelte.ts';
import { moderation } from '#lib/atproto/moderation.svelte.ts';
import type { Subject } from '#lib/atproto/moderation.ts';
import Queue from './Queue.svelte';

/** The back room's reports, as an admin signed in as the group sees them, and as one who isn't does. */

const about = (who: string, reports: number, status: Subject['status'] = 'open'): Subject => ({
	subject: `did:plc:${who}`,
	status,
	reports,
	tags: [],
	created: 0,
	updated: 0
});
const drawn = () => render(Queue).body;

beforeEach(() => {
	account.groupSession = {} as typeof account.groupSession;
	group.standing = {
		member: true,
		confirmed: true,
		roles: ['admin'],
		actions: ['label', 'mod.read', 'mod.resolve'],
		labelSpaces: [],
		request: null
	};
});
afterEach(() => {
	moderation.queue = null;
	moderation.queueStatus = 'open';
	moderation.queueMore = null;
	moderation.queueError = null;
	group.standing = null;
	account.groupSession = null;
});

it('says only the group can read the reports, to someone not signed in as it', () => {
	account.groupSession = null;
	moderation.queue = [about('ada', 2)];
	const body = drawn();
	expect(body).toContain('Only the group can read what members report');
	expect(body).not.toContain('2 reports');
	expect(body).not.toContain('Resolved');
});

it('lists what members reported, and folds away what nobody did', () => {
	moderation.queue = [about('ada', 2), about('bo', 0), about('cy', 0)];
	const body = drawn();
	expect(body).toContain('2 reports');
	expect(body).toContain('2 more that nobody reported');
	expect(body).toMatch(/<button class="unfold[^"]*"[^>]*aria-expanded="false"/);
	// Folded away is not drawn at all, so a reader of the page is not told of it twice.
	expect(body).not.toContain('Nobody has reported it');
});

it('says nothing is waiting when all that is open is what the group did itself', () => {
	moderation.queue = [about('bo', 0)];
	const body = drawn();
	expect(body).toContain('Nothing is waiting');
	expect(body).toContain('1 more that nobody reported');
	expect(body).toContain('The group hid or pinned it');
});

it('lists every resolved thing as the host gives it, reported or not', () => {
	moderation.queueStatus = 'resolved';
	moderation.queue = [about('bo', 0, 'resolved'), about('ada', 1, 'resolved')];
	const body = drawn();
	expect(body).toContain('Nobody has reported it');
	expect(body).toContain('1 report');
	expect(body).toContain('Open again');
	expect(body).not.toContain('more that nobody reported');
	expect(body.indexOf('Nobody has reported it')).toBeLessThan(body.indexOf('1 report'));
});

it('says so when nothing has been resolved', () => {
	moderation.queueStatus = 'resolved';
	moderation.queue = [];
	expect(drawn()).toContain('Nothing has been resolved yet');
});

it('shows bones while the queue is read, and why with a way to try again when it can’t be', () => {
	const reading = drawn();
	expect(reading).toContain('Reading the reports');
	expect(reading).toContain('class="bone');
	moderation.queueError = 'The group’s host did not answer.';
	const failed = drawn();
	expect(failed).toContain('The group’s host did not answer.');
	expect(failed).toContain('Try again');
	expect(failed).not.toContain('class="bone');
});

it('offers more only when the host has more', () => {
	moderation.queue = [about('ada', 1)];
	expect(drawn()).not.toMatch(/More\s*<\/button>/);
	moderation.queueMore = 'next';
	expect(drawn()).toMatch(/More\s*<\/button>/);
});
