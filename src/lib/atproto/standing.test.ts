import { describe, expect, it } from 'vitest';
import type { Standing } from './group.svelte.ts';
import { standingFromKept, standingToKeep } from './standing.ts';

const member: Standing = {
	member: true,
	confirmed: true,
	roles: ['member', 'admin'],
	actions: ['admit', 'invite'],
	labelSpaces: ['at:space/did:plc:group/net.simcluster.rooms/self'],
	request: null
};

describe('what is kept of a standing', () => {
	it('is a settled member’s, and comes back as it was', () => {
		expect(standingFromKept(standingToKeep(member))).toEqual(member);
	});

	it('is copied, so that what is kept is not what the page goes on changing', () => {
		const kept = standingToKeep(member)!;
		expect(kept.roles).toEqual(member.roles);
		expect(kept.roles).not.toBe(member.roles);
	});

	it('is nothing for someone who is not a member, or has not written their side of it', () => {
		expect(standingToKeep(null)).toBeNull();
		expect(standingToKeep({ ...member, member: false })).toBeNull();
		expect(standingToKeep({ ...member, confirmed: false })).toBeNull();
	});
});

describe('a standing read back', () => {
	it('is nothing when nothing was kept', () => {
		expect(standingFromKept(null)).toBeNull();
		expect(standingFromKept(undefined)).toBeNull();
		expect(standingFromKept('member')).toBeNull();
	});

	it('is nothing when it is not what this keeps', () => {
		const kept = standingToKeep(member)!;
		expect(standingFromKept({ ...kept, v: 2 })).toBeNull();
		expect(standingFromKept({ ...kept, roles: 'admin' })).toBeNull();
		expect(standingFromKept({ ...kept, actions: [1] })).toBeNull();
		expect(standingFromKept({ ...kept, labelSpaces: undefined })).toBeNull();
		expect(standingFromKept({ ...kept, roles: Array.from({ length: 201 }, () => 'x') })).toBeNull();
		expect(standingFromKept({ ...kept, roles: ['x'.repeat(2049)] })).toBeNull();
	});

	it('never says more than that they are a member who has confirmed', () => {
		const kept = { ...standingToKeep(member)!, member: false, request: { createdAt: 'x' } };
		expect(standingFromKept(kept)).toEqual(member);
	});
});
