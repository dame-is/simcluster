/**
 * The small circles that roam the gaps between Home's rooms, one for each of
 * the cluster's accounts active in the last half hour (Roamers.svelte), as a
 * crowd: what each is about, and where it has got to. The number is real;
 * what they do is made up. Nothing about who the accounts are is read for
 * them, and two circles that stop to talk are not two people who did.
 *
 * Each has a pace of its own and changes it after a rest. Most stroll,
 * turning where they fancy, some have somewhere to be, and a few are in a
 * hurry. One may stop by a wall for a while. Now and then some of those near
 * each other gather: they come over, stand in a loose ring that opens for
 * each as it arrives, and drift off one at a time, or two or three together,
 * who then walk side by side for a while.
 *
 * A circle has a speed and a direction that it takes a moment to change, so
 * it rounds a corner and slows to a stop, and it makes room for others near
 * it. The cells, the ways between them and the walls are in ./roam.ts.
 *
 * It moves only when it is told how long has passed (`step`), so a tab that
 * was put away goes on from where it was. Pure but for the crowd it is given,
 * so it can be tested without a browser.
 */

import { CELL } from '#lib/rooms.ts';
import {
	cellAt,
	exits,
	middleOf,
	nextCell,
	onEdge,
	openCells,
	pick,
	spaceIn,
	stepTo,
	wayOut,
	wayTo,
	within,
	type Lanes,
	type Point,
	type Space
} from './roam.ts';

/** How fast they go, in the floor's units a second: a cell is 40. */
export const PACES = {
	dawdle: [9, 16],
	stroll: [17, 32],
	hurry: [44, 58]
} as const satisfies Record<string, readonly [number, number]>;
/** How many dawdle, and how many hurry, of every one; the rest stroll. */
const DAWDLING = 0.26;
const HURRYING = 0.11;

/** How likely one is, at each cell, to stop a while, or to think of somewhere to be. */
const LOITER = 0.055;
const ERRAND = 0.05;
/** How likely one passing a gathering is to join it. */
const JOIN = 0.4;
/** How likely one leaving a gathering is to take someone along, and then a second. */
const TOGETHER = 0.45;

/** How long things last, in seconds. */
const STAND = [4, 22] as const;
const STAY = [14, 55] as const;
const OPEN_FOR = [35, 90] as const;
const COMPANY = [14, 45] as const;
/** How long one keeps to itself after a gathering. */
const SHY = [8, 24] as const;

/** One gathering to about this many of the crowd. */
const EACH = 14;
/** How many cells apart gatherings keep, and how many steps off one calls people from. */
const APART = 3;
const EARSHOT = 8;
/** How far apart those in a gathering, or walking together, stand. */
const GAP = 11;
/** How near two come before they make room, and how hard they do, in units a second. */
const NEAR = 9;
const PUSH = 34;
/** How near the point it is walking to one has to come before it goes on to the next. */
const REACH = 9;
/** The longest a step can be, in seconds: a slower page goes slower, not in jumps. */
const LONGEST = 0.1;

/**
 * What one is doing. Those who `gather` are on their way to a gathering, or in
 * it once its `members` has them; those who `leave` walk off the floor.
 */
export type Doing = 'walk' | 'stand' | 'gather' | 'follow' | 'leave';

export type Walker = Point & {
	/** How fast it is going, each way. */
	vx: number;
	vy: number;
	/** The way it faces: a step of length one, which turns after it does. */
	face: Point;
	doing: Doing;
	/** The cell it is coming from, the one it is going to, and any still to go after that. */
	from: number;
	to: number;
	route: number[];
	/** Where in a cell it walks, from 0 to 1 across and down: it weaves a little as it goes. */
	lane: Point;
	pace: number;
	hurried: boolean;
	/** When it stops standing, leaves its gathering or goes its own way. */
	until: number;
	/** Until when it joins no gathering. */
	shy: number;
	/** Where it stands, and how it has shifted its weight, till when. */
	spot: Point;
	lean: Point;
	leanUntil: number;
	/** What sets it off from the others in a ring, from -1 to 1 each: how far round, and how far out. */
	quirk: Point;
	gathering: Gathering | null;
	/** Whom it walks with, and on which side of them. */
	leader: Walker | null;
	side: 1 | -1;
	/** It has walked off, or been taken out. */
	gone: boolean;
};

export type Gathering = Point & {
	cell: number;
	/** How many it has room for. */
	size: number;
	/** Those there, and those on their way. */
	members: Walker[];
	coming: Set<Walker>;
	/** When it stops letting others in, and when one left by itself gives up on it. */
	until: number;
	alone: number;
};

export type Crowd = {
	lanes: Lanes;
	/** What there is to walk in, of each open cell. */
	spaces: ReadonlyMap<number, Space>;
	/** The cells inside the floor where ways cross. */
	crossings: ReadonlySet<number>;
	walkers: Set<Walker>;
	gatherings: Set<Gathering>;
	/** Its own clock, in seconds. */
	now: number;
	/** When the next gathering can start. */
	nextCall: number;
};

type Rand = () => number;
const between = ([least, most]: readonly [number, number], rand: Rand) =>
	least + rand() * (most - least);
const either = (rand: Rand) => rand() * 2 - 1;
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

export function newCrowd(lanes: Lanes): Crowd {
	const cells = openCells(lanes);
	return {
		lanes,
		spaces: new Map(cells.map((cell) => [cell, spaceIn(lanes, cell)])),
		crossings: new Set(
			cells.filter((cell) => !onEdge(lanes, cell) && exits(lanes, cell).length > 2)
		),
		walkers: new Set(),
		gatherings: new Set(),
		now: 0,
		nextCall: 0
	};
}

/* ── Coming and going ── */

/** Put one on the floor, somewhere in a cell or at a point in it, about to set off. */
export function enter(crowd: Crowd, cell: number, rand: Rand, point?: Point): Walker {
	const lane = { x: 0.1 + rand() * 0.8, y: 0.1 + rand() * 0.8 };
	const at = point ?? pointIn(crowd, cell, lane);
	const walker: Walker = {
		x: at.x,
		y: at.y,
		vx: 0,
		vy: 0,
		face: { x: 1, y: 0 },
		doing: 'walk',
		from: cell,
		to: cell,
		route: [],
		lane,
		pace: 0,
		hurried: false,
		until: 0,
		shy: 0,
		spot: at,
		lean: { x: 0, y: 0 },
		leanUntil: 0,
		quirk: { x: either(rand), y: either(rand) },
		gathering: null,
		leader: null,
		side: rand() < 0.5 ? 1 : -1,
		gone: false
	};
	crowd.walkers.add(walker);
	setOff(crowd, walker, rand);
	return walker;
}

/** Someone leaving the site, as a circle: from a point in a gap, briskly, by the shortest way to the floor's edge. It is `gone` once there. */
export function seeOff(crowd: Crowd, point: Point, rand: Rand): Walker {
	const cell = cellAt(crowd.lanes, point);
	const walker = enter(crowd, cell, rand, point);
	const [to = cell, ...route] = wayOut(crowd.lanes, cell);
	return Object.assign(walker, { doing: 'leave', pace: 36, hurried: true, to, route });
}

/** Take one off the floor, wherever it is: its gathering closes up, and anyone walking with it goes on alone. */
export function remove(crowd: Crowd, walker: Walker) {
	quit(crowd, walker);
	walker.gone = true;
	crowd.walkers.delete(walker);
}

/**
 * The first of a crowd, all at once and as if they had been there a while:
 * some already gathered, some standing about, a few in pairs and the rest on
 * their way. Someone who has asked for less motion sees them as this leaves them.
 */
export function fill(crowd: Crowd, count: number, rand: Rand): Walker[] {
	const cells = [...crowd.spaces.keys()];
	const come = Array.from({ length: count }, () => enter(crowd, pick(cells, rand), rand));
	for (let n = wanted(come.length); n > 0; n--) {
		const found = call(crowd, rand);
		if (!found) continue;
		// Each is there already, and part way through its stay.
		const { gathering, near } = found;
		for (const walker of near) {
			walker.x = gathering.x + either(rand) * GAP;
			walker.y = gathering.y + either(rand) * GAP;
			walker.doing = 'gather';
			walker.gathering = gathering;
			arrive(crowd, gathering, walker, rand);
			walker.until = crowd.now + rand() * STAY[1];
		}
		gathering.until = crowd.now + rand() * OPEN_FOR[1];
		for (const walker of gathering.members) {
			Object.assign(walker, stepTo(crowd.lanes, gathering, walker.spot));
		}
	}
	const leaders = new Set<Walker>();
	for (const walker of come) {
		if (walker.doing !== 'walk' || walker.hurried) continue;
		const chance = rand();
		if (chance < 0.22) {
			loiter(crowd, walker, rand);
			walker.until = crowd.now + rand() * STAND[1];
			Object.assign(walker, walker.spot);
		} else if (chance < 0.3) {
			const friend = come.find(
				(other) =>
					other !== walker && other.doing === 'walk' && !other.hurried && !leaders.has(other)
			);
			if (!friend) continue;
			leaders.add(walker);
			follow(crowd, friend, walker, rand);
			Object.assign(friend, stepTo(crowd.lanes, walker, beside(friend)));
		}
	}
	for (let n = 0; n < 12; n++) makeRoom(crowd, 0.05, rand);
	return come;
}

/* ── A moment passing ── */

/** Let some time pass, in milliseconds: who does what next, and everyone a little further on. */
export function step(crowd: Crowd, ms: number, rand: Rand) {
	const dt = clamp(ms / 1000, 0, LONGEST);
	crowd.now += dt;
	tend(crowd, rand);
	for (const walker of crowd.walkers) consider(crowd, walker, rand);
	for (const walker of crowd.walkers) move(crowd, walker, dt);
	makeRoom(crowd, dt, rand);
}

/** What one does next, where it has got as far as it was going or stood as long as it meant to. */
function consider(crowd: Crowd, walker: Walker, rand: Rand) {
	const { gathering, leader } = walker;
	const over = crowd.now >= walker.until;
	const there = () => apart(walker, pointIn(crowd, walker.to, walker.lane)) < REACH;
	switch (walker.doing) {
		case 'walk':
			if (there()) goOn(crowd, walker, rand);
			break;
		case 'leave':
			if (!there()) break;
			if (walker.route.length) advance(walker, rand);
			else walker.gone = true;
			break;
		case 'stand':
			if (over) moveOn(crowd, walker, rand);
			else shift(crowd, walker, rand);
			break;
		case 'gather':
			if (!gathering) moveOn(crowd, walker, rand);
			else if (gathering.coming.has(walker)) {
				if (apart(walker, gathering) < CELL * 0.7) arrive(crowd, gathering, walker, rand);
				else if (there() && walker.route.length) advance(walker, rand);
			} else if (over) breakAway(crowd, gathering, walker, rand);
			else shift(crowd, walker, rand);
			break;
		case 'follow':
			if (!leader || leader.gone || over || apart(walker, leader) > CELL * 1.5) {
				moveOn(crowd, walker, rand);
			} else if (leader.doing === 'gather' && leader.gathering) {
				// Where one goes the other does, if there is room for both.
				if (hasRoom(crowd, leader.gathering)) head(crowd, leader.gathering, walker);
				else moveOn(crowd, walker, rand);
			}
	}
}

/** One that has come to a cell with nothing decided: on along its way, or to something new. */
function goOn(crowd: Crowd, walker: Walker, rand: Rand) {
	if (walker.route.length) return advance(walker, rand);
	if (walker.hurried) {
		// It has got where it was going: a moment there, and then it is in less of a hurry, or off again.
		loiter(crowd, walker, rand);
		walker.until = crowd.now + 1 + rand() * 3;
		return;
	}
	if (crowd.now >= walker.shy) {
		for (const gathering of crowd.gatherings) {
			const close =
				gathering.cell === walker.to || exits(crowd.lanes, walker.to).includes(gathering.cell);
			if (close && hasRoom(crowd, gathering) && rand() < JOIN)
				return head(crowd, gathering, walker);
		}
	}
	if (rand() < LOITER) return loiter(crowd, walker, rand);
	if (rand() < ERRAND) return sendOff(crowd, walker, rand);
	walker.route = [nextCell(crowd.lanes, walker.from, walker.to, rand)];
	advance(walker, rand);
}

/** On to the next cell of its way, a little to one side of where it walked. */
function advance(walker: Walker, rand: Rand) {
	walker.from = walker.to;
	walker.to = walker.route.shift() ?? walker.to;
	walker.lane = {
		x: clamp(walker.lane.x + either(rand) * 0.22, 0.04, 0.96),
		y: clamp(walker.lane.y + either(rand) * 0.22, 0.04, 0.96)
	};
}

/** Up and off after a rest, from wherever it is, at whatever pace it now feels like. */
function moveOn(crowd: Crowd, walker: Walker, rand: Rand) {
	quit(crowd, walker);
	setOff(crowd, walker, rand);
}

function setOff(crowd: Crowd, walker: Walker, rand: Rand) {
	const mood = rand();
	walker.hurried = mood < HURRYING;
	const pace = walker.hurried ? 'hurry' : mood < HURRYING + DAWDLING ? 'dawdle' : 'stroll';
	walker.pace = between(PACES[pace], rand);
	walker.doing = 'walk';
	walker.from = walker.to = cellAt(crowd.lanes, walker);
	walker.route = [];
	if (walker.hurried) return sendOff(crowd, walker, rand);
	walker.route = [nextCell(crowd.lanes, walker.from, walker.to, rand)];
	advance(walker, rand);
}

/** Give one somewhere on the floor to be, and the way there. */
function sendOff(crowd: Crowd, walker: Walker, rand: Rand) {
	const goal = pick([...crowd.spaces.keys()], rand);
	walker.route = wayTo(crowd.lanes, walker.to, (cell) => cell === goal);
	advance(walker, rand);
}

/** Have one stand a while where it is, by a wall if there is one. */
function loiter(crowd: Crowd, walker: Walker, rand: Rand) {
	const cell = cellAt(crowd.lanes, walker);
	const space = crowd.spaces.get(cell)!;
	const { cols } = crowd.lanes;
	const ways = exits(crowd.lanes, cell);
	const [up, right, down, left] = [-cols, 1, cols, -1].map((by) => ways.includes(cell + by));
	const near = rand() * 0.18;
	const across = [...(left ? [] : [near]), ...(right ? [] : [1 - near])];
	const along = [...(up ? [] : [near]), ...(down ? [] : [1 - near])];
	walker.doing = 'stand';
	walker.until = crowd.now + between(STAND, rand);
	walker.spot = {
		x: across.length ? lerp(space.left, space.right, pick(across, rand)) : walker.x,
		y: along.length ? lerp(space.top, space.bottom, pick(along, rand)) : walker.y
	};
}

/** Those standing shift their weight now and then. */
function shift(crowd: Crowd, walker: Walker, rand: Rand) {
	if (crowd.now < walker.leanUntil) return;
	walker.lean = { x: either(rand) * 2.4, y: either(rand) * 2.4 };
	walker.leanUntil = crowd.now + 1.5 + rand() * 6;
}

/** Out of whatever it was in with others. */
function quit(crowd: Crowd, walker: Walker) {
	const { gathering } = walker;
	walker.leader = null;
	walker.gathering = null;
	if (!gathering) return;
	gathering.coming.delete(walker);
	const i = gathering.members.indexOf(walker);
	if (i < 0) return;
	gathering.members.splice(i, 1);
	arrange(crowd, gathering);
}

/* ── Gatherings ── */

/** How many gatherings a crowd of so many has. */
export const wanted = (count: number) => (count < 4 ? 0 : Math.max(1, Math.round(count / EACH)));

const hasRoom = (crowd: Crowd, { members, coming, size, until }: Gathering) =>
	crowd.now < until && members.length + coming.size < size;

/** End the gatherings that are down to one, and start another when there are too few. */
function tend(crowd: Crowd, rand: Rand) {
	for (const gathering of crowd.gatherings) {
		const count = gathering.members.length + gathering.coming.size;
		if (count > 1) gathering.alone = Infinity;
		else if (count && gathering.alone === Infinity) gathering.alone = crowd.now + 1.5 + rand() * 4;
		else if (!count || crowd.now >= gathering.alone) {
			crowd.gatherings.delete(gathering);
			for (const last of [...gathering.members, ...gathering.coming]) moveOn(crowd, last, rand);
			crowd.nextCall = Math.max(crowd.nextCall, crowd.now + rand() * 4);
		}
	}
	if (crowd.now < crowd.nextCall || crowd.gatherings.size >= wanted(crowd.walkers.size)) return;
	const found = call(crowd, rand);
	for (const walker of found?.near ?? []) head(crowd, found!.gathering, walker);
	crowd.nextCall = crowd.now + 0.3 + rand() * 1.5;
}

/** Start a gathering somewhere clear of the others, and find who is near enough to come. Null if there are not two. */
function call(crowd: Crowd, rand: Rand): { gathering: Gathering; near: Walker[] } | null {
	const { lanes } = crowd;
	const clear = [...crowd.spaces.keys()].filter((cell) =>
		[...crowd.gatherings].every(
			(other) =>
				Math.abs((other.cell % lanes.cols) - (cell % lanes.cols)) > APART ||
				Math.abs(Math.floor(other.cell / lanes.cols) - Math.floor(cell / lanes.cols)) > APART
		)
	);
	if (!clear.length) return null;
	// Where ways cross there is more room, and more people pass: most are there.
	const crossings = clear.filter((cell) => crowd.crossings.has(cell));
	const inside = clear.filter((cell) => !onEdge(lanes, cell));
	const where = rand();
	const from =
		where < 0.5 && crossings.length ? crossings : where < 0.8 && inside.length ? inside : clear;
	const cell = pick(from, rand);
	const gathering: Gathering = {
		...middleOf(lanes, cell),
		cell,
		size: sizeAt(crowd.crossings.has(cell), onEdge(lanes, cell), rand),
		members: [],
		coming: new Set(),
		until: crowd.now + between(OPEN_FOR, rand),
		alone: Infinity
	};
	const steps = within(lanes, cell, EARSHOT);
	const near = [...crowd.walkers]
		.filter(
			(walker) =>
				(walker.doing === 'walk' || walker.doing === 'stand') &&
				!walker.hurried &&
				crowd.now >= walker.shy
		)
		.flatMap((walker) => {
			const far = steps.get(cellAt(lanes, walker));
			return far === undefined ? [] : [{ walker, far: far + rand() * 3 }];
		})
		.sort((a, b) => a.far - b.far)
		.slice(0, gathering.size)
		.map(({ walker }) => walker);
	if (near.length < 2) return null;
	crowd.gatherings.add(gathering);
	return { gathering, near };
}

/** How many a gathering has room for: two or three often, and a dozen only where ways cross. */
function sizeAt(crossing: boolean, edge: boolean, rand: Rand): number {
	const chance = rand();
	if (edge) return chance < 0.5 ? 2 : 3 + Math.floor(rand() * 2);
	if (chance < 0.3) return 2 + Math.floor(rand() * 2);
	if (chance < 0.8 || !crossing) return 4 + Math.floor(rand() * 4);
	return 8 + Math.floor(rand() * 5);
}

/** Send one over to a gathering, a little quicker than a dawdle. */
function head(crowd: Crowd, gathering: Gathering, walker: Walker) {
	quit(crowd, walker);
	const at = cellAt(crowd.lanes, walker);
	walker.doing = 'gather';
	walker.gathering = gathering;
	walker.pace = Math.max(walker.pace, 22);
	walker.from = at;
	walker.route = wayTo(crowd.lanes, at, (cell) => cell === gathering.cell);
	walker.to = walker.route.shift() ?? gathering.cell;
	gathering.coming.add(walker);
}

/** One has got there: the ring opens for it. */
function arrive(crowd: Crowd, gathering: Gathering, walker: Walker, rand: Rand) {
	gathering.coming.delete(walker);
	gathering.members.push(walker);
	walker.until = crowd.now + between(STAY, rand);
	arrange(crowd, gathering);
}

/** One leaves, and may take one or two of the others along. */
function breakAway(crowd: Crowd, gathering: Gathering, walker: Walker, rand: Rand) {
	moveOn(crowd, walker, rand);
	walker.shy = crowd.now + between(SHY, rand);
	for (const chance of [TOGETHER, TOGETHER / 2]) {
		if (!gathering.members.length || rand() >= chance) return;
		const friend = pick(gathering.members, rand);
		follow(crowd, friend, walker, rand);
		friend.shy = walker.shy;
	}
}

/** Have one walk with another for a while, beside them. */
function follow(crowd: Crowd, walker: Walker, leader: Walker, rand: Rand) {
	quit(crowd, walker);
	walker.doing = 'follow';
	walker.leader = leader;
	walker.until = crowd.now + between(COMPANY, rand);
	const taken = [...crowd.walkers].some(
		(other) => other !== walker && other.leader === leader && other.side === walker.side
	);
	if (taken) walker.side = walker.side === 1 ? -1 : 1;
	// Nobody strides off from a friend.
	if (leader.hurried) Object.assign(leader, { hurried: false, pace: between(PACES.stroll, rand) });
}

/** Where one walking with another means to be: at their side, and half a step behind. */
function beside(walker: Walker): Point {
	const { leader, side } = walker;
	if (!leader) return walker;
	const { face } = leader;
	return {
		x: leader.x - face.y * side * GAP - face.x * 3,
		y: leader.y + face.x * side * GAP - face.y * 3
	};
}

/**
 * Give everyone in a gathering a place: a ring, in the order they stand round
 * it and turned so that they have the least to move, wide enough for the gaps
 * between them. It is a loose one, since nobody stands just so. From six up,
 * every third is further in, so that it looks like a knot of people and not
 * like a wheel, and one in a narrow place is drawn out along it.
 */
function arrange(crowd: Crowd, gathering: Gathering) {
	const { members } = gathering;
	const count = members.length;
	if (!count) return;
	const angle = (walker: Walker) => Math.atan2(walker.y - gathering.y, walker.x - gathering.x);
	members.sort((a, b) => angle(a) - angle(b));
	const each = (2 * Math.PI) / count;
	let sin = 0;
	let cos = 0;
	members.forEach((walker, i) => {
		sin += Math.sin(angle(walker) - i * each);
		cos += Math.cos(angle(walker) - i * each);
	});
	const turn = Math.atan2(sin, cos);
	const crowded = count > 5;
	const ring = count === 1 ? 0 : (GAP / (2 * Math.sin(Math.PI / count))) * (count > 8 ? 0.88 : 1);
	const { across, along } = reach(crowd, gathering, ring);
	members.forEach((walker, i) => {
		const at = turn + (i + walker.quirk.x * 0.3) * each;
		const out = (crowded && i % 3 === 1 ? 0.42 : 1) * (1 + walker.quirk.y * 0.25);
		walker.spot = {
			x: gathering.x + Math.cos(at) * out * across,
			y: gathering.y + Math.sin(at) * out * along
		};
	});
}

/** How far a ring goes each way: squeezed between walls that are too near for it, and longer the other way for it. */
function reach(crowd: Crowd, { cell, x, y }: Gathering, ring: number) {
	const space = crowd.spaces.get(cell)!;
	const { cols } = crowd.lanes;
	const ways = exits(crowd.lanes, cell);
	const wide = ways.includes(cell - 1) && ways.includes(cell + 1);
	const tall = ways.includes(cell - cols) && ways.includes(cell + cols);
	const across = wide ? ring : Math.min(ring, x - space.left, space.right - x);
	const along = tall ? ring : Math.min(ring, y - space.top, space.bottom - y);
	const longer = (squeezed: number) => (squeezed ? Math.min(1.7, ring / squeezed) : 1);
	return {
		across: across * (wide ? longer(along) : 1),
		along: along * (tall ? longer(across) : 1)
	};
}

/* ── Moving ── */

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A place in a cell, given as how far across and down what there is to walk in. */
function pointIn(crowd: Crowd, cell: number, lane: Point): Point {
	const space = crowd.spaces.get(cell)!;
	return { x: lerp(space.left, space.right, lane.x), y: lerp(space.top, space.bottom, lane.y) };
}

/** One a little further on: its speed eases towards the one that would take it where it means to be. */
function move(crowd: Crowd, walker: Walker, dt: number) {
	const { leader, spot, lean } = walker;
	const settled =
		walker.doing === 'stand' ||
		(walker.doing === 'gather' && !walker.gathering?.coming.has(walker));
	let want: Point;
	if (walker.doing === 'follow' && leader) {
		const goal = beside(walker);
		want = capped(
			{ x: leader.vx + (goal.x - walker.x) * 2, y: leader.vy + (goal.y - walker.y) * 2 },
			Math.max(leader.pace * 1.5, 20)
		);
	} else if (settled) {
		// Slower the nearer it gets, so it comes to a stop.
		want = capped(
			{ x: (spot.x + lean.x - walker.x) * 1.8, y: (spot.y + lean.y - walker.y) * 1.8 },
			Math.min(walker.pace, 24)
		);
	} else {
		const goal = pointIn(crowd, walker.to, walker.lane);
		const far = apart(walker, goal) || 1;
		want = {
			x: ((goal.x - walker.x) / far) * walker.pace,
			y: ((goal.y - walker.y) / far) * walker.pace
		};
	}
	const ease = 1 - Math.exp(-dt * 4.5);
	walker.vx += (want.x - walker.vx) * ease;
	walker.vy += (want.y - walker.vy) * ease;
	const speed = Math.hypot(walker.vx, walker.vy);
	if (speed > 4) {
		const turned = 1 - Math.exp(-dt * 3);
		const x = walker.face.x + (walker.vx / speed - walker.face.x) * turned;
		const y = walker.face.y + (walker.vy / speed - walker.face.y) * turned;
		const long = Math.hypot(x, y);
		if (long > 0.01) walker.face = { x: x / long, y: y / long };
	}
	shove(crowd, walker, walker.vx * dt, walker.vy * dt);
}

function capped({ x, y }: Point, most: number): Point {
	const speed = Math.hypot(x, y);
	return speed > most ? { x: (x * most) / speed, y: (y * most) / speed } : { x, y };
}

/** Move one by so much, as far as the walls let it. */
function shove(crowd: Crowd, walker: Walker, dx: number, dy: number) {
	const { x, y } = stepTo(crowd.lanes, walker, { x: walker.x + dx, y: walker.y + dy });
	walker.x = x;
	walker.y = y;
}

/** Any two too near each other each give way a little. Taken from left to right, each is held against only those just past it. */
function makeRoom(crowd: Crowd, dt: number, rand: Rand) {
	const all = [...crowd.walkers].sort((a, b) => a.x - b.x);
	for (let i = 0; i < all.length; i++) {
		const a = all[i];
		for (let j = i + 1; j < all.length; j++) {
			const b = all[j];
			const dx = a.x - b.x;
			const dy = a.y - b.y;
			// Those already moved are a little out of order, by less than this allows for.
			if (dx < -2 * NEAR) break;
			if (dx > NEAR || dx < -NEAR || dy > NEAR || dy < -NEAR) continue;
			const far = Math.hypot(dx, dy);
			if (far >= NEAR) continue;
			// Two in the very same place go whichever way comes up.
			const way = far > 0.01 ? { x: dx / far, y: dy / far } : { x: either(rand), y: either(rand) };
			const by = (1 - far / NEAR) * PUSH * dt;
			shove(crowd, a, way.x * by, way.y * by);
			shove(crowd, b, -way.x * by, -way.y * by);
		}
	}
}

/** Which of some points is nearest one: its place in the list, or -1 for none. */
export function nearestOf(points: readonly Point[], point: Point): number {
	let best = -1;
	let least = Infinity;
	points.forEach((at, i) => {
		const far = apart(at, point);
		if (far < least) [best, least] = [i, far];
	});
	return best;
}
