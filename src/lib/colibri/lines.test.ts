import { describe, expect, it } from 'vitest';
import { COLLECTIONS as C, readChannel } from './address.ts';
import {
	channelFrom,
	gistOf,
	inOrder,
	messageRecord,
	reactionRecord,
	rowsOf,
	SHOWN,
	type Options,
	type Raw
} from './lines.ts';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const GROUP = 'did:plc:thegroup';
const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const CHANNEL = readChannel(`at:space/${GROUP}/social.colibri.beta.channel.text/3mchannel`)!;
const CID = 'bafkreiabcdefghij234567';

const raw = (
	repo: string,
	collection: string,
	rkey: string,
	value: Record<string, unknown>
): Raw => ({ repo, collection, rkey, cid: 'bafy', value: { $type: collection, ...value } });

const said = (repo: string, rkey: string, text: string, more: Record<string, unknown> = {}) =>
	raw(repo, C.message, rkey, { text, createdAt: '2026-12-24T11:00:00Z', ...more });

const label = (by: string, rkey: string, of: string, val: string, more = {}) => {
	const [did, key] = of.split('/');
	const subject = { did, collection: C.message, rkey: key };
	return raw(by, C.label, rkey, { subject, val, createdAt: '2026-12-24T11:30:00Z', ...more });
};

const read = (records: Raw[], options: Partial<Options> = {}) =>
	channelFrom(records, CHANNEL, { viewer: ADA, name: (did) => did.slice(8), now: NOW, ...options });
const texts = (records: Raw[], options?: Partial<Options>) =>
	read(records, options).lines.map((line) => line.text);

describe('channelFrom', () => {
	it('reads the channel’s name and its messages, oldest first', () => {
		const channel = read([
			said(BO, '3mb', 'second'),
			said(ADA, '3ma', 'first'),
			raw(GROUP, C.channel, 'self', { name: 'general' })
		]);
		expect(channel.name).toBe('general');
		expect(channel.lines.map(({ id, text, mine }) => [id, text, mine])).toEqual([
			[`${ADA}/3ma`, 'first', true],
			[`${BO}/3mb`, 'second', false]
		]);
	});

	it('takes the name only from the account the Colibri Space is', () => {
		expect(read([raw(BO, C.channel, 'self', { name: 'mine now' })]).name).toBeNull();
	});

	it('leaves out what is not a message, and what says nothing', () => {
		expect(
			texts([
				said(BO, '3ma', ''),
				said(BO, '3mb', 'x'.repeat(2049)),
				raw(BO, C.message, '3mc', { text: 'no date' }),
				raw(BO, C.message, '3md', { text: 7, createdAt: '2026-12-24T11:00:00Z' }),
				{ ...said(BO, '3me', 'another kind'), value: { $type: 'x.y.z', text: 'another kind' } },
				{ ...said(BO, '3mf', ''), value: null },
				said(BO, '3mg', 'here')
			])
		).toEqual(['here']);
	});

	it('shows no message as later than now, and says which were changed', () => {
		const [line] = read([
			said(BO, '3ma', 'hi', {
				createdAt: '2030-01-01T00:00:00Z',
				updatedAt: '2030-01-01T00:00:00Z'
			})
		]).lines;
		expect(line.at).toBe(NOW);
		expect(line.edited).toBe(true);
	});

	it('keeps the newest, and says when there are older ones', () => {
		const many = Array.from({ length: SHOWN + 2 }, (_, i) => said(BO, `3m${1000 + i}`, String(i)));
		const channel = read(many);
		expect([channel.lines.length, channel.lines[0].text, channel.more]).toEqual([SHOWN, '2', true]);
		expect(read(many.slice(2)).more).toBe(false);
	});

	it('marks a message that is still on its way', () => {
		expect(read([{ ...said(ADA, '3ma', 'hi'), cid: '' }]).lines[0].sending).toBe(true);
		expect(read([said(ADA, '3ma', 'hi')]).lines[0].sending).toBe(false);
	});

	it('hides what the Colibri Space’s moderators have, until they take it back', () => {
		const records = [said(BO, '3ma', 'rude'), said(BO, '3mb', 'fine')];
		const hide = label(GROUP, '3mx', `${BO}/3ma`, 'hidden');
		expect(texts([...records, hide])).toEqual(['fine']);
		// Read in either order: the later key is the one that stands.
		const back = label(GROUP, '3my', `${BO}/3ma`, 'hidden', { neg: true });
		expect(texts([back, ...records, hide])).toEqual(['rude', 'fine']);
		expect(texts([...records, label(GROUP, '3mx', `${BO}/3ma`, 'moved')])).toEqual(['fine']);
	});

	it('takes nobody else’s word for hiding a message', () => {
		expect(texts([said(BO, '3ma', 'hi'), label(ADA, '3mx', `${BO}/3ma`, 'hidden')])).toEqual([
			'hi'
		]);
	});

	it('puts a message where the community places it, and takes nobody else’s word for that', () => {
		const place = (by: string, rkey: string, did: string, key: string) =>
			raw(by, C.placement, rkey, { subject: { did, rkey: key } });
		const records = [said(BO, '3ma', 'late to arrive'), said(ADA, '3mb', 'on time')];
		expect(texts([...records, place(GROUP, '3mc', BO, '3ma')])).toEqual([
			'on time',
			'late to arrive'
		]);
		expect(texts([...records, place(BO, '3mc', BO, '3ma')])).toEqual(['late to arrive', 'on time']);
	});

	it('reads what a message replies to, by its address before its key', () => {
		const uri = (key: string) => `${CHANNEL.space}/${BO}/${C.message}/${key}`;
		const parents = read([
			said(ADA, '3mb', 'by key', { parent: { did: BO, rkey: '3ma' } }),
			said(ADA, '3mc', 'by address', { parent: { did: BO, rkey: '3mz' }, parentUri: uri('3ma') }),
			said(ADA, '3md', 'elsewhere', {
				parent: { did: BO, rkey: '3ma' },
				parentUri: uri('3mq').replace('3mchannel', '3mother')
			}),
			said(ADA, '3me', 'nothing', { parent: { did: 'bo', rkey: '3ma' } }),
			said(ADA, '3mf', 'itself', { parent: { did: ADA, rkey: '3mf' } })
		]).lines.map((line) => line.parent);
		expect(parents).toEqual([`${BO}/3ma`, `${BO}/3ma`, `${BO}/3ma`, null, null]);
	});

	it('counts each person once for an emoji, and keeps the keys of the viewer’s own', () => {
		const on = (by: string, rkey: string, emoji: string) =>
			raw(by, C.reaction, rkey, { emoji, target: { did: BO, rkey: '3ma' } });
		const [line] = read([
			said(BO, '3ma', 'hi'),
			on(ADA, '3mc', '❤️'),
			on(BO, '3mb', '❤'),
			on(ADA, '3md', '❤️'),
			on(BO, '3me', ':blobcat:'),
			on(BO, '3mf', 'not an emoji')
		]).lines;
		expect(line.tallies).toEqual([
			{ emoji: '❤️', by: [BO, ADA], mine: ['3mc', '3md'] },
			{ emoji: ':blobcat:', by: [BO], mine: [] }
		]);
	});

	it('names who a bridge passed a message on for, on the community’s word alone', () => {
		const bridged = { name: 'Cee', platform: 'Discord', remoteId: '1', registration: '3mreg' };
		const [theirs, forged] = read([
			said(GROUP, '3ma', 'from over there', { bridged }),
			said(BO, '3mb', 'pretending', { bridged })
		]).lines;
		expect([theirs.by.name, theirs.from]).toEqual(['Cee', { name: 'Cee', platform: 'Discord' }]);
		expect([forged.by.name, forged.from]).toEqual(['bo', null]);
	});

	it('sorts what came with a message into pictures, spoilers and other files', () => {
		const blob = (mimeType: string) => ({ $type: 'blob', ref: { $link: CID }, mimeType, size: 9 });
		const [line] = read([
			said(BO, '3ma', '', {
				attachments: [
					{ blob: blob('image/png'), alt: 'a cat', width: 800, height: 600 },
					{ blob: blob('image/jpeg'), spoiler: true, width: -1 },
					{ blob: blob('application/pdf'), name: 'notes.pdf' },
					{ blob: blob('image/svg+xml') },
					{ blob: 'no' }
				]
			})
		]).lines;
		const kept = { repo: BO, blob: CID };
		expect(line.pictures).toEqual([
			{ ...kept, mime: 'image/png', alt: 'a cat', width: 800, height: 600 }
		]);
		expect(line.spoilers).toEqual([{ ...kept, mime: 'image/jpeg', alt: '', width: 4, height: 3 }]);
		expect(line.files).toEqual(['notes.pdf', 'A file']);
	});

	it('shows what a message passes on from another', () => {
		const forward = { source: {}, createdAt: '2026-12-23T11:00:00Z', text: 'as I said' };
		expect(read([said(BO, '3ma', '', { forward })]).lines[0].forward).toEqual({
			text: 'as I said',
			facets: []
		});
	});

	it('leaves a stub for someone blocked, with nothing of theirs in it, and waits for who is not known', () => {
		const records = [said(BO, '3ma', 'secret'), said(ADA, '3mb', 'hi')];
		const [stub, mine] = read(records, { sight: (did) => (did === BO ? 'block' : null) }).lines;
		expect(stub).toMatchObject({ veil: 'block', text: '', by: { id: BO, name: '' } });
		expect(mine.veil).toBeUndefined();
		expect(texts(records, { sight: (did) => (did === BO ? 'wait' : null) })).toEqual(['hi']);
		expect(read(records, { sight: (did) => (did === BO ? 'mute' : null) }).lines[0]).toMatchObject({
			veil: 'mute',
			text: 'secret'
		});
	});
});

describe('rowsOf', () => {
	const at = (minute: number) => `2026-12-24T11:${String(minute).padStart(2, '0')}:00Z`;
	const rows = (records: Raw[], hide: string[] = []) =>
		rowsOf(read(records).lines, (line) => (hide.includes(line.repo) ? 'mute' : null));

	it('runs one person’s messages on under one name, until a gap, a reply or someone else', () => {
		const list = rows([
			said(BO, '3ma', 'a', { createdAt: at(1) }),
			said(BO, '3mb', 'b', { createdAt: at(3) }),
			said(BO, '3mc', 'c', { createdAt: at(20) }),
			said(BO, '3md', 'd', { createdAt: at(21), parent: { did: BO, rkey: '3ma' } }),
			said(ADA, '3me', 'e', { createdAt: at(21) })
		]);
		expect(list.map((row) => row.kind === 'said' && row.lead)).toEqual([
			true,
			false,
			true,
			true,
			true
		]);
	});

	it('keeps apart the people a bridge passes messages on for', () => {
		const from = (name: string) => ({ bridged: { name, platform: 'Discord', remoteId: name } });
		const list = rows([said(GROUP, '3ma', 'a', from('Cee')), said(GROUP, '3mb', 'b', from('Dee'))]);
		expect(list.map((row) => row.kind === 'said' && row.lead)).toEqual([true, true]);
	});

	it('makes one stub of those in a row that are hidden, and starts afresh after it', () => {
		const list = rows(
			[
				said(ADA, '3ma', 'a'),
				said(BO, '3mb', 'b'),
				said('did:plc:cy', '3mc', 'c'),
				said(ADA, '3md', 'd')
			],
			[BO, 'did:plc:cy']
		);
		expect(list.map((row) => row.kind)).toEqual(['said', 'veil', 'said']);
		expect(list[1]).toMatchObject({
			ids: [`${BO}/3mb`, 'did:plc:cy/3mc'],
			by: new Set([BO, 'did:plc:cy'])
		});
		expect(list[2]).toMatchObject({ lead: true });
	});
});

describe('gistOf', () => {
	it('says what a message with no words of its own is', () => {
		const [line] = read([said(BO, '3ma', 'hi')]).lines;
		const picture = { repo: BO, blob: CID, mime: 'image/png', alt: '', width: 4, height: 3 };
		const bare = { ...line, text: '' };
		expect(gistOf(line)).toBe('hi');
		expect(gistOf({ ...bare, forward: { text: 'passed on', facets: [] } })).toBe('passed on');
		expect(gistOf({ ...bare, pictures: [picture] })).toBe('A picture');
		expect(gistOf({ ...bare, pictures: [picture], spoilers: [picture] })).toBe('2 pictures');
		expect(gistOf({ ...bare, files: ['notes.pdf'] })).toBe('notes.pdf');
	});

	it('keeps a spoiler hidden', () => {
		const facets = [
			{
				index: { byteStart: 7, byteEnd: 13 },
				features: [{ $type: 'social.colibri.beta.richtext.facet#spoiler' }]
			}
		];
		const [line] = read([said(BO, '3ma', 'it was the ghost', { facets })]).lines;
		expect(gistOf(line)).toBe('it was (spoiler)ost');
	});
});

describe('inOrder', () => {
	const line = (rkey: string, parent: string | null = null) => ({ id: rkey, rkey, parent });
	const keys = (lines: ReturnType<typeof line>[], places: [string, string][] = []) =>
		inOrder(lines, new Map(places)).map(({ id }) => id);

	it('puts a reply under what it answers, when its own key would put it above', () => {
		expect(keys([line('3ma', '3mc'), line('3mb'), line('3mc'), line('3md')])).toEqual([
			'3mb',
			'3mc',
			'3ma',
			'3md'
		]);
	});

	it('goes by where the one it answers was placed', () => {
		expect(keys([line('3ma'), line('3mb', '3ma'), line('3mc')], [['3ma', '3mx']])).toEqual([
			'3mc',
			'3ma',
			'3mb'
		]);
	});

	it('ends where replies go round in a circle', () => {
		expect(keys([line('3ma', '3mb'), line('3mb', '3ma'), line('3mc', '3mc')]).sort()).toEqual([
			'3ma',
			'3mb',
			'3mc'
		]);
	});

	it('takes a very long run of replies', () => {
		const many = Array.from({ length: 20_000 }, (_, i) =>
			line(String(50_000 - i), i ? String(50_001 - i) : null)
		);
		expect(keys(many.reverse())[0]).toBe('50000');
	});
});

describe('writing', () => {
	const members = new Map([['bo.example.com', BO]]);

	it('makes a message Colibri reads, with what it replies to both ways', () => {
		const record = messageRecord({
			space: CHANNEL.space,
			text: '  hi @bo.example.com ',
			members,
			parent: `${BO}/3ma`,
			now: NOW
		});
		expect(record).toEqual({
			$type: C.message,
			text: 'hi @bo.example.com',
			createdAt: '2026-12-24T12:00:00.000Z',
			facets: [
				{
					index: { byteStart: 3, byteEnd: 18 },
					features: [{ $type: 'social.colibri.beta.richtext.facet#mention', did: BO }]
				}
			],
			parent: { did: BO, rkey: '3ma' },
			parentUri: `${CHANNEL.space}/${BO}/${C.message}/3ma`
		});
		const [line] = read([
			{ repo: ADA, collection: C.message, rkey: '3mb', cid: '', value: record }
		]).lines;
		expect([line.text, line.parent]).toEqual(['hi @bo.example.com', `${BO}/3ma`]);
	});

	it('leaves out what a plain message has none of', () => {
		const record = messageRecord({ space: CHANNEL.space, text: 'hi', members, now: NOW });
		expect(Object.keys(record)).toEqual(['$type', 'text', 'createdAt']);
	});

	it('makes a reaction that is read back on its message', () => {
		const value = reactionRecord(CHANNEL.space, `${BO}/3ma`, '🌧️');
		expect(value).toEqual({
			$type: C.reaction,
			emoji: '🌧️',
			target: { did: BO, rkey: '3ma' },
			uri: `${CHANNEL.space}/${BO}/${C.message}/3ma`
		});
		const [line] = read([
			said(BO, '3ma', 'rain'),
			{ repo: ADA, collection: C.reaction, rkey: '3mb', cid: '', value }
		]).lines;
		expect(line.tallies).toEqual([{ emoji: '🌧️', by: [ADA], mine: ['3mb'] }]);
	});
});
