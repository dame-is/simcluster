import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { GRAIN, GROUP, LABEL, MODERATE_SCOPES, REDTHAT } from '#lib/atproto/config.ts';
import { group } from '#lib/atproto/group.svelte.ts';
import { labelRecord, labelsOf } from '#lib/atproto/labels.ts';
import type { Subject } from '#lib/atproto/moderation.ts';
import { photos } from '#lib/photos/photos.svelte.ts';
import type { PhotoSpace } from '#lib/photos/space.svelte.ts';
import type { RedthatSpace } from '#lib/redthat/space.svelte.ts';
import { redthat } from '#lib/redthat/redthat.svelte.ts';
import QueueItem from './QueueItem.svelte';

/** Something reported outside the rooms, as a moderator sees it in the back room. */

const BO = 'did:plc:bo';
const POST = `${REDTHAT.space}/${BO}/${REDTHAT.collections.post}/1`;
const written = {
	repo: BO,
	collection: REDTHAT.collections.post,
	rkey: '1',
	cid: 'bafy',
	value: { title: 'Buy my coins', text: '<b>So many</b>', createdAt: '2026-12-20T12:00:00.000Z' }
};

const drawn = (subject: string, reports = 1) => {
	const it: Subject = { subject, status: 'open', reports, tags: [], created: 0, updated: 0 };
	return render(QueueItem, { props: { subject: it } }).body;
};

/** The community as opened, holding that one post, and hidden by a label naming it at `hiddenAt`. */
function holding(value: typeof written | null, hiddenAt?: string, status = 'live') {
	const label = { repo: GROUP.did, collection: LABEL, rkey: 'k', value: null as unknown };
	if (hiddenAt) label.value = labelRecord(hiddenAt, '!hide');
	redthat.space = {
		status,
		peek: (uri: string) => (uri === POST ? value : null),
		labels: labelsOf([label])
	} as unknown as RedthatSpace;
}

/** An album in Photos, open in the pool. */
const ALBUM = `${GRAIN.space}/${BO}/${GRAIN.collections.gallery}/1`;
const pooled = () => {
	const value = { title: 'Holiday', createdAt: '2026-12-20T12:00:00.000Z' };
	const rec = { repo: BO, collection: GRAIN.collections.gallery, rkey: '1', cid: 'bafy', value };
	photos.space = {
		status: 'live',
		peek: (uri: string) => (uri === ALBUM ? rec : null),
		labels: []
	} as unknown as PhotoSpace;
};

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
	vi.restoreAllMocks();
	redthat.space = null;
	photos.space = null;
	group.standing = null;
	account.groupSession = null;
	account.groupScope = '';
	account.photos = 'unknown';
});

it('says what a reported post on redth.at says, where it is, and offers to hide it', () => {
	holding(written);
	const body = drawn(POST);
	expect(body).toContain('A post on redth.at');
	expect(body).toContain('Buy my coins. &lt;b>So many&lt;/b>');
	expect(body).toContain(`/redthat?post=${encodeURIComponent(`${BO}/1`)}`);
	expect(body).toContain('1 report');
	expect(body).toContain('Hide for everyone');
});

it('keeps its history and the box for a note folded away until they are asked for', () => {
	holding(written);
	const body = drawn(POST, 2);
	expect(body).toMatch(/<button class="facts[^"]*"[^>]*aria-expanded="false"/);
	expect(body).toContain('2 reports');
	expect(body).toContain('History');
	expect(body).not.toContain('A note for the other moderators');
	expect(body).not.toContain('<textarea');
	expect(body).toMatch(/Resolve\s*<\/button>/);
});

it.each([POST, `at://${BO}/${REDTHAT.collections.post}/1`])(
	'shows it hidden by a label on %s',
	(at) => {
		holding(written, at);
		const body = drawn(POST);
		expect(body).toContain('Show again');
		expect(body).not.toContain('Hide for everyone');
	}
);

it('says so while it is being read, and when it is not there', () => {
	expect(drawn(POST)).toContain('Reading what it says');
	holding(null);
	const body = drawn(POST);
	expect(body).toContain('It can’t be read');
	expect(body).not.toContain('Hide for everyone');
});

it('offers to hide an album, and says when nobody reported something', () => {
	pooled();
	const body = drawn(ALBUM, 0);
	expect(body).toContain('An album in Photos');
	expect(body).toContain('Holiday');
	expect(body).toContain('Nobody has reported it');
	expect(body).toContain('Hide for everyone');
});

it('asks for a new sign-in as the group where the one they have can’t hide it', () => {
	pooled();
	holding(written);
	account.groupScope = MODERATE_SCOPES.slice(0, 4).join(' ');
	const body = drawn(ALBUM);
	expect(body).toContain('Sign in as the group again');
	expect(body).toContain('hide things in Photos');
	expect(body).not.toContain('Hide for everyone');
	expect(drawn(POST)).toContain('Hide for everyone');
});

it('says where to find out why, when its space can’t be opened', () => {
	holding(null, undefined, 'denied');
	expect(drawn(POST)).toContain('Open redth.at to see why');
	// The sign-in doesn't cover Photos, so the pool never opens.
	account.photos = 'no';
	const body = drawn(ALBUM);
	expect(body).toContain('Open Photos to see why');
	expect(body).not.toContain('Reading what it says');
});
