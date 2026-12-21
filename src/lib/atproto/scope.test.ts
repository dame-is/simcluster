import { describe, expect, it } from 'vitest';
import { PREFERRED_CLIENTS_NSID } from '#lib/clients/preferred-clients.ts';
import { REGISTER_METHOD } from '#lib/push/config.ts';
import {
	ALL_SCOPE,
	ANNOUNCE_SCOPES,
	ANNOUNCEMENT,
	DECLARATION,
	DECLARE_SCOPES,
	FILE_SCOPES,
	FOLLOW_SCOPES,
	MUTE_METHODS,
	LABEL_PREFS_METHOD,
	LABEL_PREFS_SCOPES,
	MUTE_SCOPES,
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
	it('is in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of DECLARE_SCOPES) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(DECLARATION);
		expect(POST_SCOPE).not.toContain(DECLARATION);
	});
});

describe('grantsRpc', () => {
	const APPVIEW = 'did:web:api.bsky.app#bsky_appview';

	it('reads both ways of writing an rpc permission, with the audience escaped or not', () => {
		expect(
			grantsRpc(
				`rpc:${NOTIFY_METHOD}?aud=did:web:api.bsky.app%23bsky_appview`,
				NOTIFY_METHOD,
				APPVIEW
			)
		).toBe(true);
		expect(grantsRpc(`rpc?lxm=${NOTIFY_METHOD}&aud=${APPVIEW}`, NOTIFY_METHOD, APPVIEW)).toBe(true);
		expect(
			grantsRpc(
				`rpc?lxm=${NOTIFY_METHOD}&aud=did:web:api.bsky.app%23bsky_appview`,
				NOTIFY_METHOD,
				APPVIEW
			)
		).toBe(true);
		expect(grantsRpc('rpc:*?aud=did:web:api.bsky.app%23bsky_appview', NOTIFY_METHOD, APPVIEW)).toBe(
			true
		);
		expect(grantsRpc(`rpc:${NOTIFY_METHOD}?aud=*`, NOTIFY_METHOD, APPVIEW)).toBe(true);
		expect(grantsRpc('transition:generic', NOTIFY_METHOD, APPVIEW)).toBe(true);
	});

	it('is no for another method, another service, or no audience', () => {
		expect(grantsRpc(`rpc:app.bsky.feed.getPosts?aud=*`, NOTIFY_METHOD, APPVIEW)).toBe(false);
		expect(
			grantsRpc(`rpc:${NOTIFY_METHOD}?aud=did:web:example.com%23x`, NOTIFY_METHOD, APPVIEW)
		).toBe(false);
		expect(grantsRpc(`rpc:${NOTIFY_METHOD}`, NOTIFY_METHOD, APPVIEW)).toBe(false);
		expect(grantsRpc(`repo:${NOTIFY_METHOD}`, NOTIFY_METHOD, APPVIEW)).toBe(false);
	});
});

describe('the permissions asked for when wanted', () => {
	it('are in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of [...ANNOUNCE_SCOPES, ...NOTIFY_SCOPES]) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(ANNOUNCEMENT);
		expect(SCOPE).not.toContain(NOTIFY_METHOD);
		expect(POST_SCOPE).not.toContain(ANNOUNCEMENT);
		expect(POST_SCOPE).not.toContain(NOTIFY_METHOD);
	});

	it('read as granted from what asking for them asks for, and not otherwise', () => {
		expect(grantsNotifying([SCOPE, ...NOTIFY_SCOPES].join(' '))).toBe(true);
		expect(grantsNotifying(POST_SCOPE)).toBe(false);
		expect(grantsAnnouncing([SCOPE, ...ANNOUNCE_SCOPES].join(' '))).toBe(true);
		expect(grantsAnnouncing(`atproto repo:${ANNOUNCEMENT}?action=create`)).toBe(false);
		expect(grantsAnnouncing(POST_SCOPE)).toBe(false);
	});
});

describe('the permission to read someone’s choices about content warnings', () => {
	it('is one read at Bluesky’s AppView, and nothing that writes', () => {
		expect(LABEL_PREFS_SCOPES).toEqual([
			`rpc:app.bsky.actor.getPreferences?aud=${encodeURIComponent('did:web:api.bsky.app#bsky_appview')}`
		]);
	});

	it('is in the client metadata, and never in signing in', () => {
		for (const scope of LABEL_PREFS_SCOPES) expect(ALL_SCOPE.split(' ')).toContain(scope);
		for (const scope of [SCOPE, POST_SCOPE, FOLLOW_SCOPES.join(' '), REACT_SCOPES.join(' ')])
			expect(scope).not.toContain(LABEL_PREFS_METHOD);
	});

	it('is yes for what asking for it asks for, and no otherwise', () => {
		expect(grantsReadingLabelPrefs([SCOPE, ...LABEL_PREFS_SCOPES].join(' '))).toBe(true);
		expect(grantsReadingLabelPrefs([SCOPE, ...MUTE_SCOPES].join(' '))).toBe(false);
		expect(grantsReadingLabelPrefs(`rpc:${LABEL_PREFS_METHOD}?aud=did:web:elsewhere.example`)).toBe(
			false
		);
	});
});

describe('the permission to see whom someone mutes', () => {
	const aud = encodeURIComponent('did:web:api.bsky.app#bsky_appview');

	it('is two reads at Bluesky’s AppView, about the person alone, and nothing that writes', () => {
		expect(MUTE_SCOPES).toEqual([
			`rpc:app.bsky.graph.getMutes?aud=${aud}`,
			`rpc:app.bsky.graph.getListMutes?aud=${aud}`
		]);
		expect(MUTE_SCOPES.join(' ')).not.toMatch(/repo:|blob:|getProfile|getRelationships/);
	});

	it('is in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of MUTE_SCOPES) expect(all).toContain(scope);
		for (const nsid of Object.values(MUTE_METHODS)) {
			expect(SCOPE).not.toContain(nsid);
			expect(POST_SCOPE).not.toContain(nsid);
			expect(FOLLOW_SCOPES.join(' ')).not.toContain(nsid);
		}
	});

	it('is yes for what asking for it asks for, and no otherwise', () => {
		expect(grantsReadingMutes([SCOPE, ...MUTE_SCOPES].join(' '))).toBe(true);
		expect(grantsReadingMutes([SCOPE, ...FOLLOW_SCOPES, ...REACT_SCOPES].join(' '))).toBe(false);
		// Both are needed: whom they mute, and which lists.
		expect(grantsReadingMutes([SCOPE, MUTE_SCOPES[0]].join(' '))).toBe(false);
		expect(grantsReadingMutes([SCOPE, MUTE_SCOPES[1]].join(' '))).toBe(false);
		expect(grantsReadingMutes(`rpc:${MUTE_METHODS.accounts}?aud=did:web:elsewhere.example`)).toBe(
			false
		);
		expect(grantsReadingMutes('transition:generic')).toBe(true);
	});
});

describe('the Crossings opt-out permission', () => {
	it('is yes for what opting out asks for, and no without it', () => {
		expect(grantsOptingOut([SCOPE, ...OPTOUT_SCOPES].join(' '))).toBe(true);
		expect(grantsOptingOut([SCOPE, ...DECLARE_SCOPES].join(' '))).toBe(false);
		expect(grantsOptingOut(`atproto repo:${OPTOUT}?action=create`)).toBe(false);
	});

	it('is in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of OPTOUT_SCOPES) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(OPTOUT);
		expect(POST_SCOPE).not.toContain(OPTOUT);
	});

	it('names the record the consumer watches for', async () => {
		const { OPTOUT: watched } = await import('../../../consumer/lib/collections.ts');
		expect(OPTOUT).toBe(watched);
	});
});

describe('the push permission', () => {
	it('is in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of PUSH_SCOPES) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(REGISTER_METHOD);
		expect(POST_SCOPE).not.toContain(REGISTER_METHOD);
	});

	it('is yes for what turning it on asks for, and no without it', () => {
		expect(grantsPushing([SCOPE, ...PUSH_SCOPES].join(' '))).toBe(true);
		expect(grantsPushing([SCOPE, ...NOTIFY_SCOPES].join(' '))).toBe(false);
		expect(grantsPushing(SCOPE)).toBe(false);
		expect(grantsPushing(`atproto rpc:${REGISTER_METHOD}?aud=did:web:example.com%23x`)).toBe(false);
		// Both proofs: tying a device and relaying from the rooms.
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

describe('grantsPhotos', () => {
	it('is yes for what asking for the Photos room asks for', () => {
		expect(grantsPhotos([SCOPE, ...PHOTO_SCOPES].join(' '))).toBe(true);
	});

	it('is no without it, or without the pictures', () => {
		expect(grantsPhotos(SCOPE)).toBe(false);
		expect(grantsPhotos('atproto transition:generic')).toBe(false);
		// Signing in itself now asks for pictures (for redth.at), so this is the pool without signing in's scopes.
		expect(grantsPhotos(['atproto', PHOTO_SCOPES[0]].join(' '))).toBe(false);
	});

	it('is in what signing in for everything asks for, but not what signing in asks for', () => {
		for (const scope of PHOTO_SCOPES) expect(ALL_SCOPE.split(' ')).toContain(scope);
		expect(SCOPES).not.toContain(PHOTO_SCOPES[0]);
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
