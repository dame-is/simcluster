import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { group, type Member } from '#lib/atproto/group.svelte.ts';
import { profiles } from '#lib/directory/profiles.svelte.ts';
import MemberList from './MemberList.svelte';

/** The back room's member list, as someone who may put a member out sees it. */

const ME = 'did:plc:me';
const ADA = 'did:plc:ada';
const few: Member[] = [
	{ did: ADA, handle: 'ada.test', roles: ['member', 'moderator'] },
	{ did: ME, handle: 'me.test', roles: ['member', 'admin'] },
	{ did: 'did:plc:bo', handle: 'bo.test', roles: ['member'] }
];
const many: Member[] = [
	...few,
	...['cy', 'di', 'el', 'fi', 'gu'].map((who) => ({
		did: `did:plc:${who}`,
		handle: `${who}.test`,
		roles: ['member']
	}))
];
const drawn = () => render(MemberList).body;

beforeEach(() => {
	account.status = 'in';
	account.did = ME;
	account.groupSession = {} as typeof account.groupSession;
	group.members = few;
	profiles.set(ADA, { did: ADA, handle: 'ada.test', displayName: 'Ada' });
});
afterEach(() => {
	profiles.delete(ADA);
	group.members = null;
	group.membersFailed = false;
	account.groupSession = null;
	account.did = null;
	account.status = 'starting';
});

it('names each member with their handle and the roles they wear, and counts them', () => {
	const body = drawn();
	expect(body).toContain('3 members');
	expect(body).toContain('>Ada<');
	expect(body).toContain('@ada.test');
	expect(body).toContain('<span class="pill">moderator</span>');
	// Being a member is not a role worth a pill in a list of members.
	expect(body).not.toContain('<span class="pill">member</span>');
	// Someone with no name of their own goes by their handle, which is not then said twice.
	expect(body).toContain('>bo.test<');
	expect(body).not.toContain('@bo.test');
});

it('offers to put out everyone but yourself, and asks nothing until it is pressed', () => {
	const body = drawn();
	expect(body.match(/Put out\s*<\/button>/g)).toHaveLength(2);
	expect(body).toContain('>You<');
	expect(body).not.toContain('Put them out');
	expect(body).not.toContain('Sign in as the group to do it');
});

it('offers to put nobody out without the sign-in as the group, and says how', () => {
	account.groupSession = null;
	const body = drawn();
	expect(body).not.toMatch(/Put out\s*<\/button>/);
	expect(body).toContain('Sign in as the group to do it');
});

it('has a box to find a member only when the list is long', () => {
	expect(drawn()).not.toContain('type="search"');
	group.members = many;
	const body = drawn();
	expect(body).toContain('type="search"');
	expect(body).toContain('8 members');
});

it('shows bones while the list is read, and a way to try again when it can’t be', () => {
	group.members = null;
	const reading = drawn();
	expect(reading).toContain('Reading the member list');
	expect(reading).toContain('class="bone');
	group.membersFailed = true;
	const failed = drawn();
	expect(failed).toContain('The member list could not be read');
	expect(failed).toContain('Try again');
});
