import { describe, expect, it } from 'vitest';
import { PREFERRED_CLIENTS_NSID } from '#lib/clients/preferred-clients.ts';
import { REGISTER_METHOD } from '#lib/push/config.ts';
import {
	ALL_SCOPE,
	ANNOUNCE_SCOPES,
	ANNOUNCEMENT,
	COLIBRI_SCOPES,
	colibriScopes,
	DECLARATION,
	DECLARE_SCOPES,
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
	OPTOUT,
	OPTOUT_SCOPES,
	PHOTO_SCOPES,
	POST_SCOPE,
	PUSH_SCOPES,
	REACT_SCOPES,
	SCOPE,
	SCOPES,
	SCORE_SCOPES,
	SCORES_METHOD,
	TANGLED_ATTESTATION,
	TANGLED_WRITE
} from './config.ts';
import { readChannel } from '#lib/colibri/address.ts';
import {
	asksFor,
	coversSignIn,
	grants,
	grantsAnnouncing,
	grantsColibri,
	grantsDeclaring,
	grantsFiling,
	grantsFollowing,
	grantsOptingOut,
	grantsPhotos,
	grantsPosting,
	grantsPushing,
	grantsReacting,
	grantsReadingLabelPrefs,
	grantsReadingMutes,
	grantsReadingScores,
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
				`rpc:${LABEL_PREFS_METHOD}?aud=did:web:api.bsky.app%23bsky_appview`,
				LABEL_PREFS_METHOD,
				APPVIEW
			)
		).toBe(true);
		expect(
			grantsRpc(`rpc?lxm=${LABEL_PREFS_METHOD}&aud=${APPVIEW}`, LABEL_PREFS_METHOD, APPVIEW)
		).toBe(true);
		expect(
			grantsRpc(
				`rpc?lxm=${LABEL_PREFS_METHOD}&aud=did:web:api.bsky.app%23bsky_appview`,
				LABEL_PREFS_METHOD,
				APPVIEW
			)
		).toBe(true);
		expect(
			grantsRpc('rpc:*?aud=did:web:api.bsky.app%23bsky_appview', LABEL_PREFS_METHOD, APPVIEW)
		).toBe(true);
		expect(grantsRpc(`rpc:${LABEL_PREFS_METHOD}?aud=*`, LABEL_PREFS_METHOD, APPVIEW)).toBe(true);
		expect(grantsRpc('transition:generic', LABEL_PREFS_METHOD, APPVIEW)).toBe(true);
	});

	it('is no for another method, another service, or no audience', () => {
		expect(grantsRpc(`rpc:app.bsky.feed.getPosts?aud=*`, LABEL_PREFS_METHOD, APPVIEW)).toBe(false);
		expect(
			grantsRpc(
				`rpc:${LABEL_PREFS_METHOD}?aud=did:web:example.com%23x`,
				LABEL_PREFS_METHOD,
				APPVIEW
			)
		).toBe(false);
		expect(grantsRpc(`rpc:${LABEL_PREFS_METHOD}`, LABEL_PREFS_METHOD, APPVIEW)).toBe(false);
		expect(grantsRpc(`repo:${LABEL_PREFS_METHOD}`, LABEL_PREFS_METHOD, APPVIEW)).toBe(false);
	});
});

describe('the permissions asked for when wanted', () => {
	it('are in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of ANNOUNCE_SCOPES) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(ANNOUNCEMENT);
		expect(POST_SCOPE).not.toContain(ANNOUNCEMENT);
	});

	it('read as granted from what asking for them asks for, and not otherwise', () => {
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

	it('is asked for at every sign-in, and none from before is asked to sign in again for it', () => {
		for (const scope of LABEL_PREFS_SCOPES) {
			expect(ALL_SCOPE.split(' ')).toContain(scope);
			expect(SCOPE.split(' ')).toContain(scope);
			expect(SCOPES).not.toContain(scope);
		}
		const before = SCOPE.split(' ').filter((scope) => !LABEL_PREFS_SCOPES.includes(scope));
		expect(coversSignIn(before.join(' '))).toBe(true);
		expect(grantsReadingLabelPrefs(before.join(' '))).toBe(false);
	});

	it('is yes for what asking for it asks for, and no otherwise', () => {
		expect(grantsReadingLabelPrefs(SCOPE)).toBe(true);
		expect(grantsReadingLabelPrefs([...SCOPES, ...LABEL_PREFS_SCOPES].join(' '))).toBe(true);
		expect(
			grantsReadingLabelPrefs(
				[...SCOPES, ...MUTE_SCOPES, ...FOLLOW_SCOPES, ...REACT_SCOPES].join(' ')
			)
		).toBe(false);
		expect(grantsReadingLabelPrefs(`rpc:${LABEL_PREFS_METHOD}?aud=did:web:elsewhere.example`)).toBe(
			false
		);
	});
});

describe('the permission to ask the labeler for someone’s own scores', () => {
	const aud = encodeURIComponent('did:plc:oz2totnf4oo4sj3n7yxvot57#atproto_labeler');

	it('is one read at the labeler, not its list of everyone’s, and nothing that writes', () => {
		expect(SCORE_SCOPES).toEqual([`rpc:ooo.ver.mods.temp.getScores?aud=${aud}`]);
	});

	it('is asked for at every sign-in, and none from before is asked to sign in again for it', () => {
		for (const scope of SCORE_SCOPES) {
			expect(ALL_SCOPE.split(' ')).toContain(scope);
			expect(SCOPE.split(' ')).toContain(scope);
			expect(SCOPES).not.toContain(scope);
		}
		const before = SCOPE.split(' ').filter((scope) => !SCORE_SCOPES.includes(scope));
		expect(coversSignIn(before.join(' '))).toBe(true);
		expect(grantsReadingScores(before.join(' '))).toBe(false);
	});

	it('is yes for what asking for it asks for, and no otherwise', () => {
		expect(grantsReadingScores(SCOPE)).toBe(true);
		expect(grantsReadingScores([...SCOPES, ...LABEL_PREFS_SCOPES].join(' '))).toBe(false);
		expect(grantsReadingScores(`rpc:${SCORES_METHOD}?aud=did:web:elsewhere.example`)).toBe(false);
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

	it('is asked for at every sign-in, and none from before is asked to sign in again for it', () => {
		for (const scope of MUTE_SCOPES) {
			expect(ALL_SCOPE.split(' ')).toContain(scope);
			expect(SCOPE.split(' ')).toContain(scope);
			expect(SCOPES).not.toContain(scope);
		}
		const before = SCOPE.split(' ').filter((scope) => !MUTE_SCOPES.includes(scope));
		expect(coversSignIn(before.join(' '))).toBe(true);
		expect(grantsReadingMutes(before.join(' '))).toBe(false);
	});

	it('is yes for what asking for it asks for, and no otherwise', () => {
		expect(grantsReadingMutes(SCOPE)).toBe(true);
		expect(grantsReadingMutes([...SCOPES, ...MUTE_SCOPES].join(' '))).toBe(true);
		expect(grantsReadingMutes([...SCOPES, ...FOLLOW_SCOPES, ...REACT_SCOPES].join(' '))).toBe(
			false
		);
		// Both are needed: whom they mute, and which lists.
		expect(grantsReadingMutes([...SCOPES, MUTE_SCOPES[0]].join(' '))).toBe(false);
		expect(grantsReadingMutes([...SCOPES, MUTE_SCOPES[1]].join(' '))).toBe(false);
		expect(grantsReadingMutes(`rpc:${MUTE_METHODS.accounts}?aud=did:web:elsewhere.example`)).toBe(
			false
		);
		expect(grantsReadingMutes('transition:generic')).toBe(true);
	});
});

describe('what every sign-in asks for on Bluesky', () => {
	it('is reading whom they mute and their settings, and nothing that writes', () => {
		const bluesky = SCOPE.split(' ').filter((scope) => scope.includes('bsky'));
		expect(bluesky).toEqual([...MUTE_SCOPES, ...LABEL_PREFS_SCOPES]);
		expect(SCOPE).not.toMatch(/(^| )(repo|account|identity)[:?]/);
		expect(ALL_SCOPE).not.toContain('app.bsky.notification');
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
	it('is asked for at every sign-in, and is in the client metadata', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of PUSH_SCOPES) {
			expect(all).toContain(scope);
			expect(SCOPE.split(' ')).toContain(scope);
		}
		expect(grantsPushing(SCOPE)).toBe(true);
	});

	it('is one the site can do without, so a sign-in from before it is still good', () => {
		for (const scope of PUSH_SCOPES) expect(SCOPES).not.toContain(scope);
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
		// Nothing on Bluesky is needed, and what is asked for beside that only reads (above).
		expect(SCOPES.join(' ')).not.toContain('app.bsky');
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

describe('a channel of Colibri’s', () => {
	const at = (did: string, key: string) =>
		readChannel(`at:space/${did}/social.colibri.beta.channel.text/${key}`)!;
	const test = at('did:plc:test', '3mchannel');
	const asked = ['atproto', ...colibriScopes(test)].join(' ');

	it('is asked for by itself, and nothing else of the account’s', () => {
		expect(colibriScopes(test)).toEqual([
			'space:social.colibri.beta.channel.text?authority=did:plc:test&skey=3mchannel&collection=*'
		]);
		expect(grantsColibri(asked, test)).toBe(true);
		expect(grantsColibri(asked, at('did:plc:test', '3mother'))).toBe(false);
		expect(grantsColibri(asked, at('did:plc:else', '3mchannel'))).toBe(false);
	});

	it('is in what signing in asks for already, when it is the group’s', () => {
		const own = at(GROUP.did, '3mchannel');
		expect(colibriScopes(own)).toEqual([GROUP_SPACES]);
		expect(grantsColibri(SCOPE, own)).toBe(true);
		expect(grantsColibri(SCOPE, test)).toBe(false);
	});

	it('is asked of nobody on a build that has none', () => {
		expect(COLIBRI_SCOPES).toEqual([]);
		expect(colibriScopes(null)).toEqual([]);
		expect(grantsColibri(SCOPE, null)).toBe(false);
		expect(ALL_SCOPE).not.toContain('colibri');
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
