import { describe, expect, it } from 'vitest';
import type { ShelfTape } from '#lib/data/types.ts';
import {
	cannotSave,
	madeFrom,
	putting,
	remixesOf,
	SHELF_EACH,
	shelfHref,
	shelfIn,
	shelfOf,
	standing,
	taken,
	yours
} from './group.ts';
import { blank, copyOf, tapeFrom, trackOf, type Tape } from './tape.ts';

const NOW = Date.UTC(2026, 11, 24);
const ADA = { id: 'did:plc:ada', name: 'Ada' };
const BO = { id: 'did:plc:bo', name: 'Bo' };
const KEY = '3mabcdefghijk';
const key = (n: number) => `3mabcdefgh${String(n).padStart(3, '2').replace(/[01]/g, '2')}`;

function song(id: string, name = 'Night bus'): Tape {
	const tape = blank(id, NOW - 5000, name);
	return { ...tape, tracks: [trackOf('drums', tape, 'd1'), trackOf('synth', tape, 's1')] };
}

const entry = (
	by: typeof ADA,
	rkey: string,
	at: number,
	from: string | null = null
): ShelfTape => ({
	id: `${by.id}/${rkey}`,
	by,
	at,
	changed: at,
	tape: song(rkey),
	from
});

const ids = () => {
	let n = 0;
	return () => `n${n++}`;
};

describe('the shelf’s order', () => {
	it('is the tape put up last first', () => {
		const shelf = shelfOf([entry(ADA, key(2), NOW - 3000), entry(BO, key(3), NOW - 1000)]);
		expect(shelf.map((t) => t.by.name)).toEqual(['Bo', 'Ada']);
	});

	it('is the same whatever order the records were read in', () => {
		const a = entry(ADA, key(2), NOW);
		const b = entry(BO, key(3), NOW);
		expect(shelfOf([a, b]).map((t) => t.id)).toEqual(shelfOf([b, a]).map((t) => t.id));
	});

	it('shows no more than a shelf’s worth of one member’s, their newest', () => {
		const many = Array.from({ length: SHELF_EACH + 5 }, (_, i) =>
			entry(ADA, key(i + 200), NOW - i)
		);
		const shelf = shelfOf([...many, entry(BO, KEY, NOW - 90_000)]);
		expect(shelf.filter((t) => t.by.id === ADA.id)).toHaveLength(SHELF_EACH);
		expect(shelf[0].id).toBe(many[0].id);
		expect(shelf.at(-1)?.by).toBe(BO);
	});
});

describe('putting a tape up', () => {
	const shelf = [entry(ADA, KEY, NOW - 3000), entry(BO, key(3), NOW - 1000)];

	it('adds one that has not been up, made from nothing', () => {
		expect(putting(song('local'), shelf, ADA.id)).toEqual({ as: 'new', from: null });
	});

	it('changes the one it was put up as, while that is still there and theirs', () => {
		const mine = { ...song('local'), shelved: shelf[0].id };
		expect(putting(mine, shelf, ADA.id)).toEqual({ as: 'change', id: shelf[0].id });
		// Taken down since: it goes up as a new one.
		expect(putting(mine, [shelf[1]], ADA.id)).toEqual({ as: 'new', from: null });
		// Nobody changes a tape that someone else put up, whatever their browser says.
		expect(putting(mine, shelf, BO.id)).toEqual({ as: 'new', from: null });
	});

	it('says what a tape was made from', () => {
		const remix = { ...song('local'), source: shelf[1].id };
		expect(putting(remix, shelf, ADA.id)).toEqual({ as: 'new', from: shelf[1].id });
	});

	it('adds nothing for a member with a shelf’s worth up, but still changes one of theirs', () => {
		const full = Array.from({ length: SHELF_EACH }, (_, i) => entry(ADA, key(i + 200), NOW - i));
		expect(putting(song('local'), full, ADA.id)).toEqual({ as: 'full' });
		expect(putting(song('local'), full, BO.id)).toEqual({ as: 'new', from: null });
		const mine = { ...song('local'), shelved: full[3].id };
		expect(putting(mine, full, ADA.id)).toEqual({ as: 'change', id: full[3].id });
	});
});

describe('where a tape stands with the shelf', () => {
	const shelf = [entry(ADA, KEY, NOW - 3000), entry(BO, key(3), NOW - 1000)];

	it('can go up when it has not been', () => {
		expect(standing(song('local'), shelf, ADA.id)).toEqual({ is: 'off', from: null });
	});

	it('is up as it is here, or up and changed here since', () => {
		const mine = { ...song('local'), shelved: shelf[0].id };
		expect(standing(mine, shelf, ADA.id)).toEqual({ is: 'up', id: shelf[0].id, same: true });
		const slower = { ...mine, bpm: mine.bpm - 20 };
		expect(standing(slower, shelf, ADA.id)).toEqual({ is: 'up', id: shelf[0].id, same: false });
		// Taken down since, it can go up again.
		expect(standing(mine, [shelf[1]], ADA.id)).toEqual({ is: 'off', from: null });
	});

	it('has nothing for the shelf while it has no module, or only voices', () => {
		const empty = blank('local', NOW);
		expect(standing(empty, shelf, ADA.id)).toEqual({ is: 'bare', voices: false });
		const sung = { ...empty, tracks: [trackOf('voice', empty, 'v1')] };
		expect(standing(sung, shelf, ADA.id)).toEqual({ is: 'bare', voices: true });
		// One that is up already still says so, whatever has been taken off it here since.
		const stripped = { ...empty, shelved: shelf[0].id };
		expect(standing(stripped, shelf, ADA.id)).toMatchObject({ is: 'up', same: false });
	});

	it('cannot go up past a shelf’s worth, though one of theirs can still be changed', () => {
		const full = Array.from({ length: SHELF_EACH }, (_, i) => entry(ADA, key(i + 200), NOW - i));
		expect(standing(song('local'), full, ADA.id)).toEqual({ is: 'full' });
		const mine = { ...song('local'), shelved: full[3].id };
		expect(standing(mine, full, ADA.id)).toMatchObject({ is: 'up', id: full[3].id });
	});

	it('cannot go up as someone’s tape under another id, until something on it changes', () => {
		const kept = taken(shelf[1], false, 'local9', ids());
		expect(standing(kept, shelf, ADA.id)).toEqual({ is: 'unchanged', of: shelf[1] });
		const made = { ...kept, bpm: kept.bpm + 10 };
		expect(standing(made, shelf, ADA.id)).toEqual({ is: 'off', from: shelf[1] });
		// The one it was made from has gone: it goes up, and says what it was made from all the same.
		expect(standing(kept, [shelf[0]], ADA.id)).toEqual({ is: 'off', from: null });
		expect(putting(kept, [shelf[0]], ADA.id)).toEqual({ as: 'new', from: shelf[1].id });
	});
});

describe('why a tape cannot be saved', () => {
	const theirs = entry(BO, KEY, NOW - 1000);

	it('says nothing of a tape that can be', () => {
		expect(cannotSave({ is: 'off', from: null })).toBe('');
		expect(cannotSave({ is: 'up', id: theirs.id, same: false })).toBe('');
	});

	it('says what is in the way of one that cannot', () => {
		expect(cannotSave({ is: 'bare', voices: false })).toMatch(/nothing on this tape/);
		expect(cannotSave({ is: 'bare', voices: true })).toMatch(/voice stays in this browser/);
		expect(cannotSave({ is: 'full' })).toContain(String(SHELF_EACH));
		expect(cannotSave({ is: 'unchanged', of: theirs })).toContain('“Night bus” by Bo');
	});
});

describe('a member’s own tapes', () => {
	const saved = entry(ADA, KEY, NOW - 3000);
	const other = entry(ADA, key(4), NOW - 9000);
	const shelf = [saved, other, entry(BO, key(3), NOW - 1000)];
	const at = (tape: Tape, changed: number): Tape => ({ ...tape, changed });

	it('are the ones this browser holds, each saved, changed since or not saved', () => {
		const same = at({ ...song('a'), shelved: saved.id }, NOW - 100);
		const faster = at({ ...song('b'), shelved: other.id, bpm: 140 }, NOW - 200);
		const draft = at(song('c', 'Sketch'), NOW - 300);
		const list = yours([draft, faster, same], shelf, ADA.id);
		expect(list.map((one) => [one.tape.id, one.kept, one.local])).toEqual([
			['a', 'saved', true],
			['b', 'changed', true],
			['c', 'draft', true]
		]);
		expect(list[0].entry).toBe(saved);
		expect(list[2].entry).toBeNull();
	});

	it('are also the ones they saved that this browser has no copy of', () => {
		const list = yours([at(song('c', 'Sketch'), NOW - 5000)], shelf, ADA.id);
		// By when each was last changed: the two on the shelf either side of the draft.
		expect(list.map((one) => [one.entry?.id ?? null, one.kept, one.local])).toEqual([
			[saved.id, 'saved', false],
			[null, 'draft', true],
			[other.id, 'saved', false]
		]);
		expect(list[0].tape).toBe(saved.tape);
	});

	it('never count someone else’s tape as saved, whatever a tape says of itself', () => {
		const claimed = { ...song('x'), shelved: shelf[2].id };
		const list = yours([claimed], shelf, ADA.id);
		expect(list.find((one) => one.tape.id === 'x')).toMatchObject({ kept: 'draft', entry: null });
		expect(list.length).toBe(3);
	});

	it('are all drafts for someone signed out', () => {
		const mine = { ...song('a'), shelved: saved.id };
		expect(yours([mine], shelf, null)).toEqual([
			{ tape: mine, entry: null, local: true, kept: 'draft' }
		]);
	});
});

describe('a tape taken from the shelf', () => {
	const theirs = entry(BO, KEY, NOW - 1000, `${ADA.id}/${key(7)}`);

	it('has ids of the browser’s own and the music it had', () => {
		const tape = taken(theirs, false, 'local9', ids());
		expect(tape.id).toBe('local9');
		expect(tape.tracks.map((t) => t.id)).toEqual(['n0', 'n1']);
		expect(tape.tracks.map((t) => t.kind)).toEqual(['drums', 'synth']);
		expect(tape.name).toBe('Night bus');
	});

	it('is where a new one starts, when it is someone else’s', () => {
		const tape = taken(theirs, false, 'local9', ids());
		expect(tape.source).toBe(theirs.id);
		expect(tape.shelved).toBeUndefined();
		expect(putting(tape, [theirs], ADA.id)).toEqual({ as: 'new', from: theirs.id });
	});

	it('is the same tape, when it is their own', () => {
		const tape = taken(theirs, true, 'local9', ids());
		expect(tape.shelved).toBe(theirs.id);
		expect(tape.source).toBe(theirs.from);
		expect(putting(tape, [theirs], BO.id)).toEqual({ as: 'change', id: theirs.id });
	});

	it('is kept by a browser with where it stands, and a copy of it is made from it', () => {
		const mine = taken(theirs, true, 'local9', ids());
		const back = tapeFrom(JSON.parse(JSON.stringify(mine)), NOW)!;
		expect(back.shelved).toBe(theirs.id);
		expect(back.source).toBe(theirs.from);
		const copy = copyOf(back, 'local10', NOW, ids());
		expect(copy.shelved).toBeUndefined();
		expect(copy.source).toBe(theirs.id);
		// What a browser kept can be written by hand: anything that is not a shelf's id is dropped.
		const odd = tapeFrom({ ...mine, shelved: 'javascript:alert(1)', source: 42 }, NOW)!;
		expect(odd.shelved).toBeUndefined();
		expect(odd.source).toBeUndefined();
	});
});

describe('what was made from what', () => {
	const first = entry(ADA, KEY, NOW - 9000);
	const second = entry(BO, key(3), NOW - 5000, first.id);
	const third = entry(ADA, key(4), NOW - 1000, first.id);
	const shelf = [third, second, first];

	it('finds the tape one was made from while it is on the shelf', () => {
		expect(madeFrom(second, shelf)).toBe(first);
		expect(madeFrom(first, shelf)).toBeNull();
		expect(madeFrom(second, [third, second])).toBeNull();
	});

	it('counts the tapes made from one', () => {
		expect(remixesOf(first, shelf)).toBe(2);
		expect(remixesOf(second, shelf)).toBe(0);
	});
});

describe('the address of a tape on the shelf', () => {
	it('opens that tape', () => {
		const id = `${ADA.id}/${KEY}`;
		const href = shelfHref(id);
		expect(href.startsWith('/create/music?shelf=')).toBe(true);
		expect(shelfIn(new URL(href, 'https://simcluster.net').search)).toBe(id);
	});

	it('asks for nothing when what it names is not a shelf’s id', () => {
		expect(shelfIn('')).toBeNull();
		expect(shelfIn('?shelf=')).toBeNull();
		expect(shelfIn('?shelf=nonsense')).toBeNull();
		expect(shelfIn(`?shelf=${encodeURIComponent('did:plc:ada/../../x')}`)).toBeNull();
		expect(shelfIn('?tape=zabc')).toBeNull();
	});
});
