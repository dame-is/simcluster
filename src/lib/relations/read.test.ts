import { describe, expect, it } from 'vitest';
import { ALL_SCOPE, FOLLOW_SCOPES } from '#lib/atproto/config.ts';
import { XrpcError } from '#lib/atproto/xrpc.ts';
import {
	blocked,
	FOLLOW_FILTERS,
	keptBy,
	knownParts,
	mergeViewer,
	newRecord,
	ownRecord,
	readRelationships,
	readViewer,
	recordOf,
	relationWords,
	sayGraph,
	standingWord,
	UNNAMED
} from './read.ts';

const ME = 'did:plc:me';
const THEM = 'did:plc:them';
const follow = (repo: string, rkey = '3abc') => `at://${repo}/app.bsky.graph.follow/${rkey}`;
const block = (repo: string, rkey = '3def') => `at://${repo}/app.bsky.graph.block/${rkey}`;

describe('recordOf', () => {
	it('takes a record address apart', () => {
		expect(recordOf(follow(ME, '3lazy'))).toEqual({
			repo: ME,
			collection: 'app.bsky.graph.follow',
			rkey: '3lazy'
		});
	});

	it('refuses what is not one', () => {
		expect(recordOf('https://bsky.app')).toBeNull();
		expect(recordOf(`at://${ME}/app.bsky.graph.follow`)).toBeNull();
		expect(recordOf(`at://${ME}/app.bsky.graph.follow/a/b`)).toBeNull();
		expect(recordOf(42)).toBeNull();
		expect(recordOf('pending')).toBeNull();
	});
});

describe('readRelationships', () => {
	it('reads each account Bluesky knows, and leaves out the rest', () => {
		const found = readRelationships(
			{
				actor: ME,
				relationships: [
					{ $type: 'app.bsky.graph.defs#relationship', did: THEM, following: follow(ME) },
					{ $type: 'app.bsky.graph.defs#relationship', did: 'did:plc:none' },
					{ $type: 'app.bsky.graph.defs#notFoundActor', actor: 'did:plc:gone', notFound: true },
					{
						did: 'did:plc:blocks',
						blockedBy: block('did:plc:blocks'),
						followedBy: 'not a uri'
					}
				]
			},
			ME
		);
		expect([...found.keys()]).toEqual([THEM, 'did:plc:none', 'did:plc:blocks']);
		expect(found.get(THEM)).toEqual({ following: follow(ME) });
		expect(found.get('did:plc:none')).toEqual({});
		expect(found.get('did:plc:blocks')).toEqual({ blockedBy: block('did:plc:blocks') });
	});

	it('ignores an answer about someone else', () => {
		const answer = {
			actor: 'did:plc:other',
			relationships: [{ did: THEM, following: follow(ME) }]
		};
		expect(readRelationships(answer, ME).size).toBe(0);
		expect(readRelationships(null, ME).size).toBe(0);
	});
});

describe('readViewer', () => {
	const profile = (viewer: unknown) => ({ did: THEM, handle: 'them.test', viewer });

	it('reads the relation and who they know in common', () => {
		const read = readViewer(
			profile({
				following: follow(ME),
				blockingByList: { uri: 'at://did:plc:list/app.bsky.graph.listblock/3x', name: 'A list' },
				knownFollowers: {
					count: 7,
					followers: [
						{ did: 'did:plc:a', handle: 'a.test', displayName: '  Ada  ' },
						{ did: 'did:plc:b', handle: 'b.test', avatar: 'javascript:alert(1)' },
						{ handle: 'no-did.test' }
					]
				}
			}),
			THEM
		);
		expect(read?.relation).toEqual({
			following: follow(ME),
			blockingByList: 'at://did:plc:list/app.bsky.graph.listblock/3x'
		});
		expect(read?.known).toEqual({
			count: 7,
			followers: [
				{ did: 'did:plc:a', handle: 'a.test', displayName: 'Ada', avatar: undefined },
				{ did: 'did:plc:b', handle: 'b.test', displayName: undefined, avatar: undefined }
			]
		});
	});

	it('counts at least the people it names', () => {
		const read = readViewer(
			profile({
				knownFollowers: { count: 'many', followers: [{ did: 'did:plc:a', handle: 'a' }] }
			}),
			THEM
		);
		expect(read?.known.count).toBe(1);
	});

	it('says nothing without a viewer, or about someone else', () => {
		expect(readViewer({ did: THEM, handle: 'them.test' }, THEM)).toBeNull();
		expect(readViewer(profile({}), 'did:plc:other')).toBeNull();
	});

	it('reads a block of the person as the yes or no a profile gives', () => {
		// viewerState.blockedBy is a boolean, not a record's address.
		const read = readViewer(profile({ blockedBy: true }), THEM);
		expect(read?.blockedBy).toBe(true);
		expect(read?.relation).toEqual({});
		expect(readViewer(profile({ blockedBy: 'at://x' }), THEM)?.blockedBy).toBe(false);
		expect(readViewer(profile({}), THEM)?.blockedBy).toBe(false);
	});

	it('leaves the list to say a block that comes from a list', () => {
		const list = 'at://did:plc:list/app.bsky.graph.list/3x';
		const read = readViewer(profile({ blocking: list, blockingByList: { uri: list } }), THEM);
		expect(read?.relation).toEqual({ blockingByList: list });
		// A block of their own stays, with the list beside it.
		const both = readViewer(profile({ blocking: block(ME), blockingByList: { uri: list } }), THEM);
		expect(both?.relation).toEqual({ blocking: block(ME), blockingByList: list });
	});
});

describe('mergeViewer', () => {
	const read = (blockedBy: boolean, relation = {}) => ({
		relation,
		blockedBy,
		known: { count: 0, followers: [] }
	});

	it('keeps the record of a block of the person that was named before', () => {
		expect(mergeViewer({ blockedBy: block(THEM) }, read(true))).toEqual({
			blockedBy: block(THEM)
		});
		const list = 'at://did:plc:list/app.bsky.graph.listblock/3x';
		expect(mergeViewer({ blockedByList: list }, read(true))).toEqual({ blockedByList: list });
	});

	it('still says there is one when no record was known', () => {
		const merged = mergeViewer(undefined, read(true));
		expect(merged).toEqual({ blockedBy: UNNAMED });
		expect(blocked(merged)).toBe(true);
		expect(standingWord(merged)).toBe('Blocks you');
	});

	it('takes a block of the person away when the profile says there is none', () => {
		expect(mergeViewer({ blockedBy: block(THEM), following: follow(ME) }, read(false))).toEqual({});
	});

	it('takes the rest from the profile, which is newer', () => {
		expect(
			mergeViewer({ following: follow(ME) }, read(false, { followedBy: follow(THEM) }))
		).toEqual({ followedBy: follow(THEM) });
	});
});

describe('newRecord', () => {
	it('makes a follow and a block of the subject', () => {
		const now = new Date('2026-12-20T10:00:00.000Z');
		expect(newRecord('follow', THEM, now)).toEqual({
			$type: 'app.bsky.graph.follow',
			subject: THEM,
			createdAt: '2026-12-20T10:00:00.000Z'
		});
		expect(newRecord('block', THEM, now).$type).toBe('app.bsky.graph.block');
	});
});

describe('ownRecord', () => {
	it('finds the person’s own follow or block to delete', () => {
		expect(ownRecord({ following: follow(ME, '3k') }, 'follow', ME)?.rkey).toBe('3k');
		expect(ownRecord({ blocking: block(ME, '3b') }, 'block', ME)?.rkey).toBe('3b');
	});

	it('will not touch a record that is not theirs, or not of that kind', () => {
		expect(ownRecord({ following: follow(THEM) }, 'follow', ME)).toBeNull();
		expect(ownRecord({ following: block(ME) }, 'follow', ME)).toBeNull();
		expect(ownRecord({ following: 'pending' }, 'follow', ME)).toBeNull();
		expect(ownRecord(undefined, 'block', ME)).toBeNull();
	});
});

describe('relationWords', () => {
	it('says how the two stand', () => {
		expect(relationWords(undefined)).toEqual([]);
		expect(relationWords({})).toEqual([]);
		expect(relationWords({ following: 'x' })).toEqual(['You follow them']);
		expect(relationWords({ followedBy: 'x' })).toEqual(['Follows you']);
		expect(relationWords({ following: 'x', followedBy: 'y' })).toEqual(['You follow each other']);
	});

	it('puts a block first, and leaves follows unsaid beside one', () => {
		expect(relationWords({ blocking: 'x', following: 'y' })).toEqual(['You block them']);
		expect(relationWords({ blockedBy: 'x', followedBy: 'y' })).toEqual(['Blocks you']);
		expect(relationWords({ blockedByList: 'x' })).toEqual(['Blocks you']);
		expect(relationWords({ blockingByList: 'x' })).toEqual(['Blocked by a list you use']);
		expect(relationWords({ blocking: 'x', blockedBy: 'y' })).toEqual(['You block each other']);
	});
});

describe('blocked', () => {
	it('is any block, either way', () => {
		expect(blocked({ following: 'x', followedBy: 'y' })).toBe(false);
		expect(blocked({ blockedByList: 'x' })).toBe(true);
		expect(blocked(undefined)).toBe(false);
	});
});

describe('standingWord', () => {
	it('names a block before a follow back, and says nothing of their own follow', () => {
		expect(standingWord({ followedBy: follow(THEM) })).toBe('Follows you');
		expect(standingWord({ following: follow(ME) })).toBeNull();
		expect(standingWord({ blocking: block(ME), followedBy: follow(THEM) })).toBe('Blocked');
		expect(standingWord({ blockingByList: 'x' })).toBe('Blocked');
		expect(standingWord({ blockedBy: block(THEM), followedBy: follow(THEM) })).toBe('Blocks you');
		expect(standingWord(undefined)).toBeNull();
	});
});

describe('keptBy', () => {
	const f = follow(ME);
	const back = follow(THEM);
	const kept = (r: Parameters<typeof keptBy>[1]) =>
		FOLLOW_FILTERS.filter((filter) => keptBy(filter, r));

	it('sorts follows into each filter', () => {
		expect(kept({ following: f })).toEqual(['all', 'following']);
		expect(kept({ followedBy: back })).toEqual(['all', 'followers', 'notFollowing']);
		expect(kept({ following: f, followedBy: back })).toEqual([
			'all',
			'following',
			'followers',
			'mutual'
		]);
		expect(kept({})).toEqual(['all', 'notFollowing']);
	});

	it('keeps an account not read yet, or with a block, under everyone only', () => {
		expect(kept(undefined)).toEqual(['all']);
		expect(kept({ following: f, blocking: block(ME) })).toEqual(['all']);
		expect(kept({ blockedByList: 'at://did:plc:x/app.bsky.graph.listblock/4' })).toEqual(['all']);
	});
});

describe('knownParts', () => {
	const a = { did: 'did:plc:a', handle: 'a' };
	const b = { did: 'did:plc:b', handle: 'b' };
	const c = { did: 'did:plc:c', handle: 'c' };

	it('names the first two and counts the rest', () => {
		expect(knownParts({ count: 9, followers: [a, b, c] })).toEqual({ named: [a, b], others: 7 });
		expect(knownParts({ count: 1, followers: [a] })).toEqual({ named: [a], others: 0 });
		expect(knownParts({ count: 3, followers: [] })).toEqual({ named: [], others: 3 });
	});
});

describe('sayGraph', () => {
	it('tells a missing permission from a server that is down', () => {
		const scope = new XrpcError('x', 403, 'ScopeMissingError', 'no');
		const expired = new XrpcError('x', 401, null, 'expired');
		const down = new XrpcError('x', 502, null, 'bad gateway');
		expect(sayGraph(scope)).toMatch(/doesn’t allow this yet/);
		expect(sayGraph(expired)).toMatch(/Sign in again/);
		expect(sayGraph(down)).toMatch(/didn’t answer/);
		expect(sayGraph(new TypeError('Failed to fetch'))).toMatch(/didn’t go through/);
	});
});

describe('the following scopes', () => {
	it('ask to create and delete follows and blocks, and not to update them', () => {
		const graph = FOLLOW_SCOPES.filter((s) => s.startsWith('repo:app.bsky.graph.'));
		expect(graph).toEqual([
			'repo:app.bsky.graph.follow?action=create&action=delete',
			'repo:app.bsky.graph.block?action=create&action=delete'
		]);
		// No repo permission without a collection, which would cover every record type.
		expect(ALL_SCOPE.split(' ').some((s) => /^repo(:\*|\?|$)/.test(s))).toBe(false);
	});

	it('ask for profiles only at Bluesky’s AppView', () => {
		expect(FOLLOW_SCOPES).toContain(
			'rpc:app.bsky.actor.getProfile?aud=did%3Aweb%3Aapi.bsky.app%23bsky_appview'
		);
	});
});
