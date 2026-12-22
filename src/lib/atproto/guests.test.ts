import { describe, expect, it } from 'vitest';
import { guestsAmong, handedPass, isGuest, otherRoles, standingLine } from './guests.ts';

describe('isGuest', () => {
	it('goes by the role, and by nothing else', () => {
		expect(isGuest(['member', 'guest'])).toBe(true);
		expect(isGuest(['member'])).toBe(false);
		expect(isGuest(['member', 'simcluster'])).toBe(false);
		expect(isGuest(undefined)).toBe(false);
	});
});

describe('guestsAmong', () => {
	it('picks out the members with the role, by DID', () => {
		const guests = guestsAmong([
			{ did: 'did:plc:a', roles: ['member'] },
			{ did: 'did:plc:b', roles: ['member', 'guest'] },
			{ did: 'did:plc:c', roles: ['admin', 'member'] }
		]);
		expect([...guests]).toEqual(['did:plc:b']);
	});
});

describe('standingLine', () => {
	it('says member or guest, and names the roles that say something more', () => {
		expect(standingLine(['member'], 'simcluster')).toBe('You are a member of simcluster.');
		expect(standingLine(['member', 'guest'], 'simcluster')).toBe('You are a guest of simcluster.');
		expect(standingLine(['admin', 'member'], 'simcluster')).toBe(
			'You are a member of simcluster (admin).'
		);
		expect(otherRoles(['member', 'guest', 'moderator'])).toEqual(['moderator']);
	});
});

describe('handedPass', () => {
	const inviteOnly = true;

	it('hands a pass to anyone with the role, on the list or not', () => {
		const roles = ['member', 'guest'];
		expect(handedPass({ roles, inviteOnly, justJoined: false, onList: true })).toBe(true);
		expect(handedPass({ roles, inviteOnly, justJoined: true, onList: undefined })).toBe(true);
	});

	it('hands one to someone who has just joined and is not on the list, before the role is given', () => {
		const roles = ['member'];
		expect(handedPass({ roles, inviteOnly, justJoined: true, onList: false })).toBe(true);
		expect(handedPass({ roles, inviteOnly, justJoined: true, onList: true })).toBe(false);
	});

	it('takes nobody for a guest in a group that can be joined without being asked', () => {
		const facts = { roles: ['member'], justJoined: true, onList: false };
		expect(handedPass({ ...facts, inviteOnly: false })).toBe(false);
		expect(handedPass({ ...facts, roles: ['member', 'guest'], inviteOnly: false })).toBe(true);
	});

	it('takes nobody for a guest because the list did not load, or because they lost the label since', () => {
		const roles = ['member'];
		expect(handedPass({ roles, inviteOnly, justJoined: true, onList: undefined })).toBe(false);
		expect(handedPass({ roles, inviteOnly, justJoined: false, onList: false })).toBe(false);
	});
});
