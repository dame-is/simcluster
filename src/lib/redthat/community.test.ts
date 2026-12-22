import { describe, expect, it } from 'vitest';
import { selfLabels } from '#lib/labels/labels.ts';
import { GROUP, LABEL, REDTHAT } from '#lib/atproto/config.ts';
import {
	blobCid,
	commentRecord,
	communityFrom,
	hasSubstance,
	hotness,
	ordered,
	parseUri,
	postRecord,
	recordUri,
	refTo,
	voteKey,
	voteRecord,
	type Raw
} from './community.ts';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const ME = 'did:plc:me';
const KAI = 'did:plc:kai';
const ADA = 'did:plc:ada';
const C = REDTHAT.collections;
const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';
let n = 0;

const at = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();
const cid = () => `bafyreib${String(++n).padStart(4, '0')}`;
const uriOf = (raw: Raw) => recordUri(raw.repo, raw.collection, raw.rkey);
const ref = (raw: Raw) => ({ uri: uriOf(raw), cid: raw.cid });
const opts = { viewer: ME, name: (did: string) => did.slice(8), now: NOW };

function post(
	repo: string,
	title: string,
	hoursAgo: number,
	more: Record<string, unknown> = {}
): Raw {
	return {
		repo,
		collection: C.post,
		rkey: `3post${++n}`,
		cid: cid(),
		value: { $type: C.post, title, createdAt: at(hoursAgo), ...more }
	};
}

function comment(repo: string, root: Raw, parent: Raw, text: string, hoursAgo = 1): Raw {
	return {
		repo,
		collection: C.comment,
		rkey: `3comment${++n}`,
		cid: cid(),
		value: {
			$type: C.comment,
			reply: { root: ref(root), parent: ref(parent) },
			text,
			createdAt: at(hoursAgo)
		}
	};
}

function vote(repo: string, subject: Raw, direction: string, hoursAgo = 1, rkey?: string): Raw {
	return {
		repo,
		collection: C.vote,
		rkey: rkey ?? voteKey(subject)!,
		cid: cid(),
		value: { $type: C.vote, subject: ref(subject), direction, createdAt: at(hoursAgo) }
	};
}

function label(uri: string, val: string, repo: string = GROUP.did): Raw {
	return {
		repo,
		collection: LABEL,
		rkey: `3label${++n}`,
		cid: cid(),
		value: { $type: LABEL, uri, val, cts: at(0) }
	};
}

describe('addresses', () => {
	it('reads an address in the space, and a plain at:// one, the same', () => {
		const inSpace = `${REDTHAT.space}/${KAI}/${C.post}/3abc`;
		expect(parseUri(inSpace)).toEqual({ repo: KAI, collection: C.post, rkey: '3abc' });
		expect(parseUri(`at://${KAI}/${C.post}/3abc`)).toEqual({
			repo: KAI,
			collection: C.post,
			rkey: '3abc'
		});
	});

	it('refuses an address in another space, or one that is not a record', () => {
		expect(parseUri(`at:space/${GROUP.did}/net.simcluster.rooms/self/${KAI}/${C.post}/3abc`)).toBe(
			null
		);
		expect(parseUri(`${REDTHAT.space}/${KAI}/${C.post}`)).toBe(null);
		expect(parseUri(`${REDTHAT.space}/kai/${C.post}/3abc`)).toBe(null);
	});

	it('keys a vote by the author of what it is on, and its key', () => {
		expect(voteKey({ repo: KAI, rkey: '3abc' })).toBe(`${KAI}:3abc`);
		expect(voteKey({ repo: 'did:web:host%3A80', rkey: '3abc' })).toBe(null);
	});
});

describe('communityFrom', () => {
	it('lists posts newest first, with what they share', () => {
		const old = post(KAI, 'Old one', 10, {
			embed: { $type: `${C.post}#link`, uri: 'https://example.com/a', title: 'A page' }
		});
		const fresh = post(ME, 'New one', 1, { text: 'Hello' });
		const community = communityFrom([old, fresh], opts);
		expect(community.posts.map((p) => p.title)).toEqual(['New one', 'Old one']);
		expect(community.posts[0]).toMatchObject({ mine: true, text: 'Hello', embed: null });
		expect(community.posts[1].embed).toEqual({
			kind: 'link',
			uri: 'https://example.com/a',
			title: 'A page',
			description: ''
		});
	});

	it('leaves out what is not a post it can show', () => {
		const noTitle = post(KAI, '   ', 1);
		const wrongType = { ...post(KAI, 'x', 1), value: { $type: C.comment, title: 'x' } };
		const badLink = post(KAI, 'Bad link', 1, {
			embed: { $type: `${C.post}#link`, uri: 'javascript:alert(1)' }
		});
		const community = communityFrom([noTitle, wrongType, badLink], opts);
		expect(community.posts.map((p) => p.title)).toEqual(['Bad link']);
		expect(community.posts[0].embed).toBe(null);
	});

	it('reads pictures, however their blobs come', () => {
		const asJson = { $type: 'blob', ref: { $link: CID }, mimeType: 'image/jpeg', size: 10 };
		const asCid = { $type: 'blob', ref: { toString: () => CID }, mimeType: 'image/png', size: 10 };
		const pics = post(KAI, 'Pictures', 1, {
			embed: {
				$type: `${C.post}#images`,
				images: [
					{ image: asJson, alt: 'A cat', aspectRatio: { width: 4, height: 3 } },
					{ image: asCid, alt: '' },
					{ image: { $type: 'blob', ref: { $link: CID }, mimeType: 'text/html' }, alt: '' }
				]
			}
		});
		const [shown] = communityFrom([pics], opts).posts;
		expect(shown.embed).toEqual({
			kind: 'images',
			images: [
				{ repo: KAI, cid: CID, alt: 'A cat', aspect: { width: 4, height: 3 } },
				{ repo: KAI, cid: CID, alt: '', aspect: null }
			]
		});
		expect(blobCid({ cid: CID, mimeType: 'image/gif' })).toBe(CID);
	});

	it('takes a picture’s ref only as a CID', () => {
		const blob = (ref: unknown) => blobCid({ $type: 'blob', ref, mimeType: 'image/png' });
		expect(blob({ toString: () => CID })).toBe(CID);
		expect(blob(Object.create(null))).toBe(null);
		expect(blob([Object.create(null)])).toBe(null);
		expect(blob({})).toBe(null);
	});

	it('keeps a facet only when it has what its kind needs', () => {
		const index = { byteStart: 0, byteEnd: 5 };
		const facet = (feature: Record<string, unknown>) => ({ index, features: [feature] });
		const link = facet({ $type: 'app.bsky.richtext.facet#link', uri: 'https://example.com/' });
		const mention = facet({ $type: 'app.bsky.richtext.facet#mention', did: KAI });
		const tag = facet({ $type: 'app.bsky.richtext.facet#tag', tag: 'hello' });
		const facets = [
			link,
			mention,
			tag,
			facet({ $type: 'app.bsky.richtext.facet#link', did: KAI }),
			facet({ $type: 'app.bsky.richtext.facet#mention', tag: 'hello' }),
			facet({ $type: Object.create(null), uri: 'https://example.com/' }),
			facet({ uri: 'https://example.com/' })
		];
		const community = communityFrom([post(KAI, 'Marked', 1, { text: 'Hello', facets })], opts);
		expect(community.posts[0].facets).toEqual([link, mention, tag]);
	});

	it('puts comments under their post, each answering the post or a comment', () => {
		const p = post(KAI, 'Talk', 5);
		const first = comment(ME, p, p, 'First', 4);
		const answer = comment(ADA, p, first, 'Answer', 3);
		const elsewhere = comment(ADA, post(KAI, 'Gone', 2), p, 'Nowhere');
		const community = communityFrom([p, first, answer, elsewhere], opts);
		const list = community.comments.get(`${KAI}/${p.rkey}`)!;
		expect(list.map((c) => [c.text, c.parent])).toEqual([
			['First', null],
			['Answer', `${ME}/${first.rkey}`]
		]);
		expect(community.posts[0]).toMatchObject({ comments: 2, last: NOW - 3 * 3600_000 });
	});

	it('reads comments that point with plain at:// addresses', () => {
		const p = post(KAI, 'Talk', 5);
		const plain = comment(ME, p, p, 'Hi');
		const value = plain.value as Record<string, unknown>;
		const at = { uri: `at://${KAI}/${C.post}/${p.rkey}`, cid: p.cid };
		value.reply = { root: at, parent: at };
		expect(communityFrom([p, plain], opts).comments.get(`${KAI}/${p.rkey}`)).toHaveLength(1);
	});

	it('counts one vote for each person, their latest, and marks the viewer’s', () => {
		const p = post(KAI, 'Vote', 5);
		const votes = [
			vote(ME, p, 'up', 2),
			vote(ADA, p, 'up', 3, '3first'),
			vote(ADA, p, 'down', 1, '3second'),
			vote(KAI, p, 'sideways')
		];
		const [shown] = communityFrom([p, ...votes], opts).posts;
		expect(shown.tally).toEqual({ up: 1, down: 1, score: 0, mine: 'up', mineKey: voteKey(p) });
	});

	it('leaves out what the group hides or takes down, and whoever it takes out', () => {
		const hidden = post(KAI, 'Hidden', 3);
		const kept = post(ME, 'Kept', 2);
		const byAda = post(ADA, 'By Ada', 1);
		const onKept = comment(ADA, kept, kept, 'From Ada');
		const records = [
			hidden,
			kept,
			byAda,
			onKept,
			label(uriOf(hidden), '!hide'),
			label(ADA, '!takedown'),
			label(uriOf(kept), '!hide', KAI)
		];
		const community = communityFrom(records, opts);
		expect(community.posts.map((p) => p.title)).toEqual(['Kept']);
		expect(community.comments.size).toBe(0);
	});

	it('reads the content warnings on a post or comment, and those the group adds', () => {
		const warned = post(KAI, 'Warned', 3, { labels: selfLabels(['nudity']) });
		const plain = post(ADA, 'Plain', 2, { labels: 'porn' });
		const answer = comment(ADA, warned, warned, 'Look');
		const { posts, comments } = communityFrom(
			[
				warned,
				plain,
				answer,
				label(uriOf(warned), 'graphic-media'),
				label(uriOf(answer), 'sexual'),
				// Another member can't put one on someone else's post, and a pin isn't one.
				label(uriOf(plain), 'porn', KAI),
				label(uriOf(plain), 'pin')
			],
			opts
		);
		expect(posts.map((p) => [p.title, p.warnings])).toEqual([
			['Plain', []],
			['Warned', ['nudity', 'graphic-media']]
		]);
		expect(comments.get(posts[1].id)![0].warnings).toEqual(['sexual']);
	});

	it('stubs what someone hidden from the viewer wrote, and waits on who isn’t known yet', () => {
		const blocked = post(KAI, 'Blocked', 3, { text: 'secret' });
		const muted = post(ADA, 'Muted', 2);
		const unknown = post('did:plc:new', 'Unknown', 1);
		const sight = (did: string) =>
			did === KAI
				? ('block' as const)
				: did === ADA
					? ('mute' as const)
					: did === ME
						? null
						: 'wait';
		const community = communityFrom([blocked, muted, unknown], { ...opts, sight });
		expect(community.posts.map((p) => [p.title, p.veil, p.by.name])).toEqual([
			['Muted', 'mute', 'ada'],
			['', 'block', '']
		]);
		expect(community.posts[1].text).toBe('');
	});

	it('reads the group’s topics, and what each post is filed under', () => {
		const topics: Raw = {
			repo: GROUP.did,
			collection: REDTHAT.topics,
			rkey: 'self',
			cid: cid(),
			value: {
				$type: REDTHAT.topics,
				topics: [{ name: 'Links' }, { name: 'links' }, { name: 'Projects' }, { name: '' }],
				createdAt: at(10)
			}
		};
		const filed = post(KAI, 'Filed', 1, { topic: 'Projects', topics: ['Projects', 'Links'] });
		const community = communityFrom([topics, filed], opts);
		expect(community.topics).toEqual(['Links', 'Projects']);
		expect(community.posts[0].topics).toEqual(['Projects', 'Links']);
	});
});

describe('ordered', () => {
	const p = (title: string, hoursAgo: number, score: number, topics: string[] = []) => ({
		...communityFrom([post(KAI, title, hoursAgo)], opts).posts[0],
		topics,
		tally: { up: Math.max(score, 0), down: Math.max(-score, 0), score, mine: null, mineKey: null }
	});

	it('ranks hot by votes worn down by age', () => {
		const fresh = p('Fresh', 1, 1);
		const old = p('Old', 48, 10);
		expect(hotness(fresh, NOW)).toBeGreaterThan(hotness(old, NOW));
		expect(ordered([old, fresh], 'hot', NOW).map((x) => x.title)).toEqual(['Fresh', 'Old']);
	});

	it('ranks top by score and new by date, and keeps to a topic', () => {
		const a = p('A', 1, 0, ['Links']);
		const b = p('B', 5, 3);
		const c = p('C', 3, -2, ['links']);
		expect(ordered([a, b, c], 'top', NOW).map((x) => x.title)).toEqual(['B', 'A', 'C']);
		expect(ordered([a, b, c], 'new', NOW).map((x) => x.title)).toEqual(['A', 'C', 'B']);
		expect(ordered([a, b, c], 'new', NOW, 'Links').map((x) => x.title)).toEqual(['A', 'C']);
	});
});

describe('writing', () => {
	const members = new Map([['ada.example.com', ADA]]);

	it('makes a post with its links and mentions marked, its link and its topic', () => {
		const record = postRecord({
			title: '  A link  ',
			text: 'Look at example.com with @ada.example.com and #tags',
			members,
			link: { uri: 'https://example.com/', title: 'Example', description: ' ' },
			topic: 'Links',
			now: NOW
		});
		expect(record).toMatchObject({
			$type: C.post,
			title: 'A link',
			embed: { $type: `${C.post}#link`, uri: 'https://example.com/', title: 'Example' },
			topic: 'Links',
			topics: ['Links'],
			createdAt: new Date(NOW).toISOString()
		});
		const facets = record.facets as { features: { $type: string }[] }[];
		expect(facets.map((f) => f.features[0].$type)).toEqual([
			'app.bsky.richtext.facet#link',
			'app.bsky.richtext.facet#mention'
		]);
		expect(record).not.toHaveProperty('embed.description');
	});

	it('asks for words or a link under a title, and takes either or both', () => {
		const link = 'https://example.com/';
		expect(hasSubstance({ text: '', link: null })).toBe(false);
		expect(hasSubstance({ text: ' \n ', link: null })).toBe(false);
		expect(hasSubstance({ text: 'Hello', link: null })).toBe(true);
		expect(hasSubstance({ text: '', link })).toBe(true);
		expect(hasSubstance({ text: 'Hello', link })).toBe(true);
	});

	it('puts content warnings on pictures the way Bluesky and Grain do, and only on pictures', () => {
		const pictures = [{ blob: { cid: 1 }, alt: '' }];
		const warnings = ['sexual'];
		const labels = {
			$type: 'com.atproto.label.defs#selfLabels',
			values: [{ val: 'sexual' }]
		};
		const made = { title: 'Pictures', text: 'Look', members, now: NOW };
		expect(postRecord({ ...made, pictures, warnings }).labels).toEqual(labels);
		expect(postRecord({ ...made, pictures, warnings: [] })).not.toHaveProperty('labels');
		expect(postRecord({ ...made, warnings })).not.toHaveProperty('labels');
		const root = { uri: `${REDTHAT.space}/${KAI}/${C.post}/3abc`, cid: 'bafyone' };
		const said = { root, parent: root, text: 'Look', members, now: NOW };
		expect(commentRecord({ ...said, pictures, warnings }).labels).toEqual(labels);
		expect(commentRecord({ ...said, warnings })).not.toHaveProperty('labels');
	});

	it('leaves out what is empty, and puts pictures before a link', () => {
		const record = postRecord({
			title: 'Pictures',
			text: ' ',
			members,
			link: { uri: 'https://example.com/' },
			pictures: [{ blob: { cid: 1 }, alt: ' A cat ', width: 4, height: 3 }]
		});
		expect(record).not.toHaveProperty('text');
		expect(record).not.toHaveProperty('topic');
		expect(record.embed).toEqual({
			$type: `${C.post}#images`,
			images: [{ image: { cid: 1 }, alt: 'A cat', aspectRatio: { width: 4, height: 3 } }]
		});
	});

	it('makes a comment that the community reads back under its post', () => {
		const p = post(KAI, 'Talk', 5);
		const shown = communityFrom([p], opts).posts[0];
		const value = commentRecord({
			root: refTo(shown),
			parent: refTo(shown),
			text: 'Hello there',
			members,
			now: NOW
		});
		const back: Raw = { repo: ME, collection: C.comment, rkey: '3mine', cid: cid(), value };
		const list = communityFrom([p, back], opts).comments.get(shown.id)!;
		expect(list.map((c) => [c.text, c.parent, c.mine])).toEqual([['Hello there', null, true]]);
	});

	it('makes a vote the community counts', () => {
		const p = post(KAI, 'Vote', 5);
		const shown = communityFrom([p], opts).posts[0];
		const back: Raw = {
			repo: ME,
			collection: C.vote,
			rkey: voteKey(shown)!,
			cid: cid(),
			value: voteRecord(refTo(shown), 'down', NOW)
		};
		expect(communityFrom([p, back], opts).posts[0].tally).toMatchObject({
			down: 1,
			score: -1,
			mine: 'down'
		});
	});
});

describe('records as redth.at writes them', () => {
	// The shapes of the first records in the group's space, written on redth.at (December 2026),
	// with the members' DIDs and the CIDs made up.
	const SPACE = `at:space/${GROUP.did}/at.redth.forum/self`;
	const POSTER = 'did:plc:poster';
	const REPLIER = 'did:plc:replier';
	const POST_CID = 'bafyreicq5sbee5qutzcwjnjd3fnmnh4774be4o3tjnxonq6v4iasvbkq5u';
	const COMMENT_CID = 'bafyreieun2e7xmspf6mwehizypvi74ruy6qua4yogouqtf5tojjm45ddga';
	const postUri = `${SPACE}/${POSTER}/at.redth.forum.post/3n57555cx432a`;
	const commentUri = `${SPACE}/${REPLIER}/at.redth.forum.comment/3n575qth5yw2h`;
	const records: Raw[] = [
		{
			repo: GROUP.did,
			collection: 'com.atproto.space.policy',
			rkey: 'self',
			cid: 'bafyreidpsprdvnoi3jzz4r362a6mfdxo72kpqapfyr6pxsg2qi5r3xuhk4',
			value: { $type: 'com.atproto.space.policy', policy: { publicRead: false } }
		},
		{
			repo: GROUP.did,
			collection: 'at.redth.forum.topics',
			rkey: 'self',
			cid: 'bafyreihyqmif64vmqxqkuvdgdnu7abiiatbrhb7vqjadpqufwfz3p7vhia',
			value: { $type: 'at.redth.forum.topics', createdAt: '2026-12-21T18:06:52.446Z', topics: [] }
		},
		{
			repo: POSTER,
			collection: C.post,
			rkey: '3n57555cx432a',
			cid: POST_CID,
			value: { $type: C.post, createdAt: '2026-12-21T18:10:35.295Z', title: 'first' }
		},
		{
			repo: POSTER,
			collection: C.vote,
			rkey: `${POSTER}:3n57555cx432a`,
			cid: 'bafyreicecpqbds44xivpkr7mbhl3fhmnrbtak3ybadlao2ohiuif4atxuu',
			value: {
				$type: C.vote,
				createdAt: '2026-12-21T18:10:35.564Z',
				direction: 'up',
				subject: { cid: POST_CID, uri: postUri }
			}
		},
		{
			repo: REPLIER,
			collection: C.comment,
			rkey: '3n575qth5yw2h',
			cid: COMMENT_CID,
			value: {
				$type: C.comment,
				createdAt: '2026-12-21T18:21:36.096Z',
				reply: {
					parent: { cid: POST_CID, uri: postUri },
					root: { cid: POST_CID, uri: postUri }
				},
				text: 'second'
			}
		},
		{
			repo: REPLIER,
			collection: C.vote,
			rkey: `${REPLIER}:3n575qth5yw2h`,
			cid: 'bafyreigqqf5sw35mnlodbenzdr3pvufkb66y2mtyqvljs3jlhe37ryzz7i',
			value: {
				$type: C.vote,
				createdAt: '2026-12-21T18:21:36.591Z',
				direction: 'up',
				subject: { cid: COMMENT_CID, uri: commentUri }
			}
		}
	];
	const later = Date.parse('2026-12-21T19:00:00Z');

	it('reads the post, its comment, the votes and the topics', () => {
		const c = communityFrom(records, { ...opts, viewer: REPLIER, now: later });
		expect(c.posts).toHaveLength(1);
		const [first] = c.posts;
		expect(first).toMatchObject({ title: 'first', uri: postUri, cid: POST_CID, comments: 1 });
		expect(first.tally).toMatchObject({ up: 1, down: 0, score: 1, mine: null });
		const [second] = c.comments.get(first.id) ?? [];
		expect(second).toMatchObject({ text: 'second', parent: null, uri: commentUri, mine: true });
		expect(second.tally).toMatchObject({ up: 1, score: 1, mine: 'up' });
		expect(c.topics).toEqual([]);
	});

	it('writes addresses and vote keys the same way', () => {
		expect(recordUri(POSTER, C.post, '3n57555cx432a')).toBe(postUri);
		expect(voteKey({ repo: REPLIER, rkey: '3n575qth5yw2h' })).toBe(`${REPLIER}:3n575qth5yw2h`);
		expect(parseUri(commentUri)).toEqual({
			repo: REPLIER,
			collection: C.comment,
			rkey: '3n575qth5yw2h'
		});
	});
});
