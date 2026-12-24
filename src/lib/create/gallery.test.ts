import { describe, expect, it } from 'vitest';
import type { ShelfTape } from '#lib/data/types.ts';
import {
	fitting,
	isOrder,
	kindsOn,
	makersOn,
	narrowed,
	ORDERS,
	shown,
	tally,
	WHOLE,
	WITH,
	type Looking
} from './gallery.ts';
import { blank, KIND_IDS, trackOf, type ModuleId } from './tape.ts';

const NOW = Date.UTC(2026, 11, 24);
const ADA = { id: 'did:plc:ada', name: 'Ada' };
const BO = { id: 'did:plc:bo', name: 'Bo' };
const CY = { id: 'did:plc:cy', name: 'Çy' };

/** A tape on the shelf, saved `ago` minutes before now. */
function entry(
	by: typeof ADA,
	key: string,
	name: string,
	modules: ModuleId[],
	ago: number,
	over: { bpm?: number; from?: string } = {}
): ShelfTape {
	let tape = { ...blank(key, NOW, name), bpm: over.bpm ?? 96 };
	modules.forEach((module, i) => {
		tape = { ...tape, tracks: [...tape.tracks, trackOf(module, tape, `t${i}`)] };
	});
	const at = NOW - ago * 60_000;
	return { id: `${by.id}/${key}`, by, at, changed: at, tape, from: over.from ?? null };
}

// As the shelf comes: the tape saved last first.
const kettle = entry(BO, 'k4', 'Kettle', ['pads', 'theremin'], 5, { bpm: 128 });
const long = entry(CY, 'k3', 'night bus, the long way', ['drums', 'bass', 'strings'], 20, {
	bpm: 92,
	from: `${ADA.id}/k1`
});
const rain = entry(BO, 'k2', 'Paper rain', ['drums', 'strings'], 60, { bpm: 96 });
const bus = entry(ADA, 'k1', 'Night Bus', ['drums', 'synth'], 300, { bpm: 104 });
const second = entry(BO, 'k0', 'Tape 10', ['synth'], 400, { bpm: 96, from: `${ADA.id}/k1` });
const SHELF = [kettle, long, rain, bus, second];

const names = (tapes: ShelfTape[]) => tapes.map((t) => t.tape.name);
const look = (change: Partial<Looking>): Looking => ({ ...WHOLE, ...change });

describe('the orders', () => {
	it('start with the shelf’s own, and each has a name', () => {
		expect(ORDERS[0].id).toBe('new');
		expect(WHOLE.order).toBe('new');
		for (const order of ORDERS) expect(order.name).not.toBe('');
		expect(new Set(ORDERS.map((o) => o.id)).size).toBe(ORDERS.length);
	});

	it('are told from anything else', () => {
		expect(isOrder('made')).toBe(true);
		expect(isOrder('loudest')).toBe(false);
		expect(isOrder(null)).toBe(false);
	});
});

describe('what is on the shelf to choose from', () => {
	it('lists the instruments there are, in the board’s order, a bass as the synth it is', () => {
		expect(kindsOn(SHELF)).toEqual(['drums', 'synth', 'strings', 'theremin', 'pads']);
		expect(kindsOn([long])).toEqual(['drums', 'synth', 'strings']);
		expect(kindsOn([])).toEqual([]);
	});

	it('has a short name for every instrument', () => {
		for (const kind of KIND_IDS) expect(WITH[kind]).toMatch(/^[A-Z][a-z]+$/);
	});

	it('lists who has tapes there by name, with how many', () => {
		expect(makersOn(SHELF, null)).toEqual([
			{ id: ADA.id, name: 'Ada', tapes: 1 },
			{ id: BO.id, name: 'Bo', tapes: 3 },
			{ id: CY.id, name: 'Çy', tapes: 1 }
		]);
	});

	it('puts the member first where they have any', () => {
		expect(makersOn(SHELF, CY.id).map((m) => m.name)).toEqual(['Çy', 'Ada', 'Bo']);
		expect(makersOn(SHELF, 'did:plc:nobody').map((m) => m.name)).toEqual(['Ada', 'Bo', 'Çy']);
	});
});

describe('the tapes that show', () => {
	it('are the whole shelf as it comes, when nothing is asked for', () => {
		expect(shown(SHELF, WHOLE)).toEqual(SHELF);
		expect(narrowed(WHOLE)).toBe(false);
	});

	it('leave the shelf it was given as it was', () => {
		const before = [...SHELF];
		shown(SHELF, look({ order: 'old' }));
		shown(SHELF, look({ order: 'name' }));
		expect(SHELF).toEqual(before);
	});

	it('can be found by a word of the name, whatever its capitals', () => {
		expect(names(shown(SHELF, look({ find: 'NIGHT' })))).toEqual([
			'night bus, the long way',
			'Night Bus'
		]);
	});

	it('can be found by who saved them, with or without the accent', () => {
		expect(names(shown(SHELF, look({ find: 'cy' })))).toEqual(['night bus, the long way']);
		expect(names(shown(SHELF, look({ find: 'Çy' })))).toEqual(['night bus, the long way']);
	});

	it('must hold every word looked for, in the name or the maker’s', () => {
		expect(names(shown(SHELF, look({ find: '  bo   rain ' })))).toEqual(['Paper rain']);
		expect(shown(SHELF, look({ find: 'bo night' }))).toEqual([]);
	});

	it('can be kept to one member’s', () => {
		expect(names(shown(SHELF, look({ by: BO.id })))).toEqual(['Kettle', 'Paper rain', 'Tape 10']);
	});

	it('can be kept to those with an instrument, and with every one asked for', () => {
		expect(names(shown(SHELF, look({ with: ['strings'] })))).toEqual([
			'night bus, the long way',
			'Paper rain'
		]);
		expect(names(shown(SHELF, look({ with: ['strings', 'synth'] })))).toEqual([
			'night bus, the long way'
		]);
		expect(shown(SHELF, look({ with: ['voice'] }))).toEqual([]);
	});

	it('fit everything asked for at once', () => {
		const looking = look({ find: 'rain', by: BO.id, with: ['drums'] });
		expect(names(shown(SHELF, looking))).toEqual(['Paper rain']);
		expect(narrowed(looking)).toBe(true);
	});
});

describe('the order they show in', () => {
	it('is oldest first when asked', () => {
		expect(names(shown(SHELF, look({ order: 'old' })))).toEqual([
			'Tape 10',
			'Night Bus',
			'Paper rain',
			'night bus, the long way',
			'Kettle'
		]);
	});

	it('is by name, capitals aside, with a number read as a number', () => {
		const two = entry(ADA, 'k9', 'Tape 2', ['synth'], 1);
		expect(names(shown([two, ...SHELF], look({ order: 'name' })))).toEqual([
			'Kettle',
			'Night Bus',
			'night bus, the long way',
			'Paper rain',
			'Tape 2',
			'Tape 10'
		]);
	});

	it('is by how fast, either way, with the newer first of two as fast', () => {
		expect(names(shown(SHELF, look({ order: 'fast' })))).toEqual([
			'Kettle',
			'Night Bus',
			'Paper rain',
			'Tape 10',
			'night bus, the long way'
		]);
		expect(names(shown(SHELF, look({ order: 'slow' })))).toEqual([
			'night bus, the long way',
			'Paper rain',
			'Tape 10',
			'Night Bus',
			'Kettle'
		]);
	});

	it('is by how many tapes were made from each, counting those that don’t show', () => {
		expect(names(shown(SHELF, look({ order: 'made' })))[0]).toBe('Night Bus');
		// Both tapes made from Ada's are left out, and hers is still the one most made from.
		const adas = entry(ADA, 'k8', 'Later', ['synth'], 2);
		expect(names(shown([adas, ...SHELF], look({ order: 'made', by: ADA.id })))).toEqual([
			'Night Bus',
			'Later'
		]);
	});

	it('does not count as leaving anything out', () => {
		expect(narrowed(look({ order: 'slow' }))).toBe(false);
		expect(narrowed(look({ find: '   ' }))).toBe(false);
		expect(narrowed(look({ find: 'a' }))).toBe(true);
		expect(narrowed(look({ by: ADA.id }))).toBe(true);
		expect(narrowed(look({ with: ['pads'] }))).toBe(true);
	});
});

describe('what was chosen, once the shelf has changed', () => {
	it('stays as it is while it still fits', () => {
		const looking = look({ by: BO.id, with: ['pads'], find: 'k', order: 'fast' });
		expect(fitting(looking, SHELF)).toBe(looking);
	});

	it('lets go of a member with no tapes left, and of an instrument no tape has', () => {
		const looking = look({ by: ADA.id, with: ['theremin', 'drums'], find: 'k', order: 'fast' });
		expect(fitting(looking, [long, rain])).toEqual({
			find: 'k',
			order: 'fast',
			by: null,
			with: ['drums']
		});
	});
});

describe('how many', () => {
	it('says the whole shelf, or how many of it show', () => {
		expect(tally(5, 5, WHOLE)).toBe('5 tapes');
		expect(tally(1, 1, WHOLE)).toBe('1 tape');
		expect(tally(2, 5, look({ find: 'night' }))).toBe('2 of 5 tapes');
		expect(tally(0, 1, look({ with: ['voice'] }))).toBe('0 of 1 tape');
		// Another order leaves nothing out.
		expect(tally(5, 5, look({ order: 'old' }))).toBe('5 tapes');
	});
});
