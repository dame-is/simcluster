import { describe, expect, it } from 'vitest';
import { PREFERRED_CLIENTS_NSID } from '#lib/clients/preferred-clients.ts';
import { REGISTER_METHOD } from '#lib/push/config.ts';
import {
	ALL_SCOPE,
	ANNOUNCE_SCOPES,
	ANNOUNCEMENT,
	DECLARATION,
	DECLARE_SCOPES,
	EXTRA_SCOPES,
	FILE_SCOPES,
	FOLLOW_SCOPES,
	GRAIN,
	GROUP,
	GROUP_SPACES,
	MUTE_METHODS,
	LABEL_PREFS_METHOD,
	LABEL_PREFS_SCOPES,
	MUTE_SCOPES,
	NEEDED_SPACES,
	NOTIFY_METHOD,
	NOTIFY_SCOPES,
	OPTOUT,
	OPTOUT_SCOPES,
	PHOTO_SCOPES,
	POST_SCOPE,
	PUSH_SCOPES,
	REACT_SCOPES,
	SCOPE,
	SCOPES,
	TANGLED_ATTESTATION,
	TANGLED_WRITE
} from './config.ts';
import {
	asksFor,
	coversSignIn,
	grants,
	grantsAnnouncing,
	grantsDeclaring,
	grantsFiling,
	grantsFollowing,
	grantsNotifying,
	grantsOptingOut,
	grantsPhotos,
	grantsPosting,
	grantsPushing,
	grantsReacting,
	grantsReadingLabelPrefs,
	grantsReadingMutes,
	grantsRpc,
	grantsSpace
} from './scope.ts';

describe('grants', () => {
	it('reads both ways of writing a repo permission', () => {
		expect(grants('atproto repo:app.bsky.feed.post', 'delete')).toBe(true);
		expect(grants('atproto repo?collection=app.bsky.feed.post&action=create', 'create')).toBe(true);
		expect(grants('atproto repo?collection=app.bsky.feed.post&action=create', 'update')).toBe(
			false
		);
		expect(grants('atproto repo:*?action=create&action=update', 'update')).toBe(true);
		expect(grants('atproto transition:generic', 'delete')).toBe(true);
	});

	it('is no for other collections and other resources', () => {
		expect(grants('atproto repo:app.bsky.feed.like', 'create')).toBe(false);
		expect(grants('atproto rpc:app.bsky.feed.post', 'create')).toBe(false);
	});
});

describe('grantsPosting', () => {
	it('is yes for what signing in to post asks for', () => {
		expect(grantsPosting(POST_SCOPE)).toBe(true);
	});

	it('is no for what signing in asks for', () => {
		expect(grantsPosting(SCOPE)).toBe(false);
		expect(grantsPosting('')).toBe(false);
		expect(grantsPosting(undefined)).toBe(false);
	});

	it('needs making, editing and deleting all three', () => {
		expect(grantsPosting('atproto repo:app.bsky.feed.post?action=create')).toBe(false);
		expect(
			grantsPosting('atproto repo:app.bsky.feed.post?action=create&action=update&action=delete')
		).toBe(true);
	});
});

describe('the scopes', () => {
	it('asks for posting only on top of what signing in asks for', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of SCOPES) expect(all).toContain(scope);
		expect(all).toContain('repo:app.bsky.feed.post');
		expect(all).toContain('blob:image/*');
		expect(SCOPE).not.toContain('app.bsky.feed.post');
	});
});

describe('grantsDeclaring', () => {
	it('is yes for what publishing asks for, on top of anything else', () => {
		expect(grantsDeclaring([SCOPE, ...DECLARE_SCOPES].join(' '))).toBe(true);
		expect(grantsDeclaring([POST_SCOPE, ...DECLARE_SCOPES].join(' '))).toBe(true);
		expect(grantsDeclaring('atproto transition:generic')).toBe(true);
	});

	it('is no without it, or with only one of making and replacing', () => {
		expect(grantsDeclaring(SCOPE)).toBe(false);
		expect(grantsDeclaring(POST_SCOPE)).toBe(false);
		expect(grantsDeclaring(`atproto repo:${DECLARATION}?action=create`)).toBe(false);
	});

	it('names the same record as Aturi’s helpers', () => {
		expect(DECLARATION).toBe(PREFERRED_CLIENTS_NSID);
	});
});

describe('the declaration permission', () => {
	it('is asked for at every sign-in, and is in the client metadata', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of PUSH_SCOPES) {
			expect(all).toContain(scope);
			expect(SCOPE.split(' ')).toContain(scope);
		}
		expect(grantsPushing(SCOPE)).toBe(true);
	});

	it('is one the site can do without, so a sign-in from before it is still good', () => {
		for (const scope of EXTRA_SCOPES) expect(SCOPES).not.toContain(scope);
		expect(coversSignIn(SCOPES.join(' '))).toBe(true);
		expect(grantsPushing(SCOPES.join(' '))).toBe(false);
	});

	it('takes both proofs, for this site’s push service only', () => {
		expect(grantsPushing(`atproto rpc:${REGISTER_METHOD}?aud=did:web:example.com%23x`)).toBe(false);
		// Both proofs: showing what is theirs, and relaying from the rooms.
		expect(grantsPushing(`atproto ${PUSH_SCOPES[0]}`)).toBe(false);
		expect(PUSH_SCOPES).toHaveLength(2);
	});
});

describe('the permission to file an issue on Tangled', () => {
	const REPO = 'did:plc:6gj2qshlv56npwpdjeeg5d7k';

	it('is yes for what filing asks for, for the site’s repository or any', () => {
		expect(grantsFiling([SCOPE, ...FILE_SCOPES].join(' '), REPO)).toBe(true);
		expect(grantsFiling([SCOPE, ...FILE_SCOPES].join(' '))).toBe(true);
	});

	it('is no without either half', () => {
		expect(grantsFiling(SCOPE, REPO)).toBe(false);
		expect(grantsFiling(`atproto rpc:${TANGLED_WRITE}?aud=*`, REPO)).toBe(false);
		expect(grantsFiling(`atproto repo:${TANGLED_ATTESTATION}?action=create`, REPO)).toBe(false);
		// A token for some other method is not one for making a record.
		expect(
			grantsFiling(
				`atproto rpc:com.atproto.repo.deleteRecord?aud=* repo:${TANGLED_ATTESTATION}`,
				REPO
			)
		).toBe(false);
	});

	it('is in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of FILE_SCOPES) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(TANGLED_WRITE);
		expect(POST_SCOPE).not.toContain(TANGLED_WRITE);
		expect(SCOPE).not.toContain(TANGLED_ATTESTATION);
	});
});

describe('the Bluesky permissions signing in may leave out', () => {
	/** What signing in asked for before liking, reposting, following and blocking could be left out. */
	const BEFORE = [...SCOPES, ...REACT_SCOPES, ...FOLLOW_SCOPES].join(' ');

	it('are not part of what signing in always asks for', () => {
		expect(SCOPE).not.toContain('app.bsky');
		for (const scope of [...REACT_SCOPES, ...FOLLOW_SCOPES]) expect(SCOPES).not.toContain(scope);
	});

	it('are in the client metadata', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of [...REACT_SCOPES, ...FOLLOW_SCOPES]) expect(all).toContain(scope);
	});

	it('read as granted from what asking for each asks for, and not from the other', () => {
		expect(grantsReacting([SCOPE, ...REACT_SCOPES].join(' '))).toBe(true);
		expect(grantsReacting([SCOPE, ...FOLLOW_SCOPES].join(' '))).toBe(false);
		expect(grantsFollowing([SCOPE, ...FOLLOW_SCOPES].join(' '))).toBe(true);
		expect(grantsFollowing([SCOPE, ...REACT_SCOPES].join(' '))).toBe(false);
		expect(grantsReacting(SCOPE)).toBe(false);
		expect(grantsFollowing(POST_SCOPE)).toBe(false);
	});

	it('read as granted for a sign-in from before they were optional', () => {
		expect(grantsReacting(BEFORE)).toBe(true);
		expect(grantsFollowing(BEFORE)).toBe(true);
		expect(grantsReacting('atproto transition:generic')).toBe(true);
	});

	it('need every part: liking without reading posts as the person is no', () => {
		const likes = REACT_SCOPES.filter((scope) => scope.startsWith('repo:'));
		expect(grantsReacting([SCOPE, ...likes].join(' '))).toBe(false);
		const graph = FOLLOW_SCOPES.filter((scope) => scope.startsWith('repo:'));
		expect(grantsFollowing([SCOPE, ...graph].join(' '))).toBe(false);
	});
});

describe('asksFor', () => {
	it('is yes when a sign-in asked for all that signing in asks for now, or more', () => {
		expect(asksFor(SCOPE, SCOPES)).toBe(true);
		expect(asksFor(POST_SCOPE, SCOPES)).toBe(true);
		// So nobody who signed in before the Bluesky parts were optional is sent back to sign in.
		expect(asksFor([...SCOPES, ...REACT_SCOPES, ...FOLLOW_SCOPES].join(' '), SCOPES)).toBe(true);
	});

	it('is no when signing in now asks for something it didn’t', () => {
		expect(asksFor(SCOPES.slice(1).join(' '), SCOPES)).toBe(false);
		expect(asksFor('', SCOPES)).toBe(false);
		expect(asksFor(undefined, SCOPES)).toBe(false);
	});
});

/** How signing in named each of the group's spaces before it asked for them all at once. */
const byName = (type: string, collections: string[]) =>
	`space:${type}?authority=${GROUP.did}&skey=self&${collections.map((c) => `collection=${c}`).join('&')}`;

/** What signing in asked for then. */
const BY_NAME = SCOPES.flatMap((scope) =>
	scope === GROUP_SPACES
		? NEEDED_SPACES.map(({ type, collections }) => byName(type, collections))
		: [scope]
).join(' ');

describe('the group’s spaces', () => {
	const inSpace = (type: string, authority: string = GROUP.did) => ({
		type,
		authority,
		skey: 'self'
	});

	it('are one permission, which reads and writes in every one of them', () => {
		expect(SCOPES.filter((scope) => scope.includes(`authority=${GROUP.did}`))).toEqual([
			GROUP_SPACES
		]);
		const all = ['read', 'create', 'update', 'delete'] as const;
		for (const { type, collections } of NEEDED_SPACES)
			expect(grantsSpace(GROUP_SPACES, inSpace(type), collections, all)).toBe(true);
		expect(grantsSpace(GROUP_SPACES, inSpace('x.later'), ['x.later.record'], all)).toBe(true);
	});

	it('are no other group’s, and nothing in it makes or changes a space', () => {
		const elsewhere = inSpace(NEEDED_SPACES[0].type, 'did:plc:h');
		expect(
			grantsSpace(GROUP_SPACES, elsewhere, NEEDED_SPACES[0].collections.slice(0, 1), ['read'])
		).toBe(false);
		expect(GROUP_SPACES).not.toContain('manage');
	});

	it('name every collection outright: without that, servers grant no writing', () => {
		expect(GROUP_SPACES).toContain('collection=*');
	});
});

describe('coversSignIn', () => {
	it('is yes for what signing in asks for', () => {
		expect(coversSignIn(SCOPE)).toBe(true);
		expect(coversSignIn(POST_SCOPE)).toBe(true);
	});

	it('is yes for a sign-in that named the group’s spaces, so nobody is sent back', () => {
		expect(BY_NAME).not.toContain(GROUP_SPACES);
		expect(coversSignIn(BY_NAME)).toBe(true);
	});

	it('is no with a space, a collection or anything else missing', () => {
		for (const { type, collections } of NEEDED_SPACES) {
			const named = byName(type, collections);
			expect(coversSignIn(BY_NAME.replace(named, ''))).toBe(false);
			expect(coversSignIn(BY_NAME.replace(named, byName(type, collections.slice(1))))).toBe(false);
		}
		expect(coversSignIn(BY_NAME.replace('blob:image/*', ''))).toBe(false);
		expect(coversSignIn(GROUP_SPACES)).toBe(false);
		expect(coversSignIn('')).toBe(false);
		expect(coversSignIn(undefined)).toBe(false);
	});
});

describe('grantsPhotos', () => {
	it('is yes for what signing in asks for, and what the Photos room asks for', () => {
		expect(grantsPhotos(SCOPE)).toBe(true);
		expect(grantsPhotos(['atproto', ...PHOTO_SCOPES].join(' '))).toBe(true);
	});

	it('is yes for a sign-in that asked for the pool by name', () => {
		const pool = byName(GRAIN.type, Object.values(GRAIN.collections));
		expect(grantsPhotos(`${BY_NAME} ${pool}`)).toBe(true);
	});

	it('is no without the pool, or without the pictures', () => {
		expect(grantsPhotos(BY_NAME)).toBe(false);
		expect(grantsPhotos('atproto transition:generic')).toBe(false);
		expect(grantsPhotos(`atproto ${GROUP_SPACES}`)).toBe(false);
	});
});

describe('grantsSpace', () => {
	const pool = { type: 'x.pool', authority: 'did:plc:g', skey: 'self' };

	it('reads the type, authority, key, collections and actions', () => {
		const one = 'space:x.pool?authority=did:plc:g&skey=self&collection=x.a&collection=x.b';
		expect(grantsSpace(one, pool, ['x.a', 'x.b'], ['read', 'create'])).toBe(true);
		expect(grantsSpace(one, pool, ['x.c'], ['read'])).toBe(false);
		expect(grantsSpace(one, { ...pool, authority: 'did:plc:h' }, ['x.a'], ['read'])).toBe(false);
		expect(grantsSpace(one, { ...pool, type: 'y.pool' }, ['x.a'], ['read'])).toBe(false);
		const reading = 'space:*?authority=*&collection=*&action=read';
		expect(grantsSpace(reading, pool, ['x.a'], ['read'])).toBe(true);
		expect(grantsSpace(reading, pool, ['x.a'], ['delete'])).toBe(false);
	});

	it('is no when the authority is left out: that means the person’s own spaces', () => {
		expect(grantsSpace('space:x.pool?collection=*', pool, ['x.a'], ['read'])).toBe(false);
	});
});
