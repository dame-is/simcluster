/*
 * The simcluster mark, alive.
 *
 * The mark is eleven accounts in three communities. Nothing about its shape is
 * stored: each time it is drawn the three outlines are worked out again from
 * where the accounts are, so they flex, part and join as the accounts move.
 *
 * The follows spell the site's initials. Four accounts of the first community
 * are joined in a row that reads as an S, and four of the second as a C. The
 * other follows inside those two are cut more lightly, so the letters lead.
 *
 * A mark draws lots for what it does: how it arrives, what it does at rest, how
 * it answers a pointer and a press, and the pace and size of each. Every draw
 * comes from one seed, so a visit can be played again, and no two visits are
 * quite alike.
 *
 * It can also wait. While the page is waiting for something the communities
 * take turns stepping out, round and round, and when it comes every account
 * lights once. That is the same every time, since it has to be known for what
 * it is; only its pace, which way round it goes and who goes first are drawn.
 *
 * src/lib/ui/Logo.svelte draws the mark as it stands at rest and hands that
 * drawing to a Mark, which redraws it from then on.
 */

/** Ways to arrive: one is drawn each time the mark comes onto a page. */
export type Arrival = 'gather' | 'dock' | 'bud' | 'pop';
/** Things to do at rest. */
export type Idle = 'drift' | 'breathe' | 'signal' | 'visit';
/** Answers to a pointer: one is drawn each time a pointer comes. */
export type Answer = 'lean' | 'shy' | 'spread';
/** Answers to a press: one is drawn at each press. */
export type Press = 'ripple' | 'squeeze' | 'signal';

/** What a mark may do, by name. */
export interface Habits {
	arrive: Arrival[];
	rest: Idle[];
	point: Answer[];
	press: Press[];
	/** At rest, do one thing at a time with quiet between. Otherwise all of `rest` runs at once. */
	turns: boolean;
	/** How far things move. */
	amount: number;
	/** How long the quiet between two things lasts. */
	slow: number;
	/**
	 * A side that arrivals keep clear of, as the direction it lies in: 0 is to the
	 * right, where the site's name stands beside the mark. null lets them come from anywhere.
	 */
	away: number | null;
}

type Slot = 'arrive' | 'rest' | 'point' | 'press';
type Roll = () => number;
type Point = [number, number];
type Wave = [number, number, number, number];
/** A stretch of time within an arrival. */
interface Timed {
	start: number;
	took: number;
}
/** An arrival with its lots drawn: how long it lasts, and where everything is at any moment of it. */
interface Plan {
	length: number;
	place(age: number, mark: Mark): void;
}
/** The parts of one drawing of the mark on the page. */
interface View {
	cuts: SVGPathElement[];
	least: SVGPathElement[];
	holes: SVGCircleElement[];
	dots: SVGCircleElement[];
	bead: SVGCircleElement;
	ties: SVGPathElement;
	hulls: SVGPathElement[];
	width: number[];
	floor: number[];
}

const R = 13.5; // how far an account's ground reaches
const INSET = 2; // how far an outline stays inside its ground
const ROUND = 3; // how round the corner is where a border meets the shore
const HOLE = 5.2; // the hole that shows an account
const CENTRE = [49, 49];
/** The fastest an account moves while the mark is `gentle`, in the drawing's units a second. */
const GENTLE = 10;
/** The least time between two drawings while it is, in milliseconds: every other frame at 60 a second. */
const SLOW_FRAME = 26;

// x, y and community (0, 1, 2) of each account when the mark is at rest.
export const HOME: [number, number, number][] = [
	// The first community, whose follows make an S.
	[40, 18, 0],
	[19, 22, 0],
	[39, 45, 0],
	[18, 50, 0],
	// The second, whose follows make a C.
	[80, 35, 1],
	[60, 38, 1],
	[59, 61, 1],
	[78, 69, 1],
	// The third: one account at the top right, two at the bottom.
	[66, 18, 2],
	[26, 75, 2],
	[48, 80, 2]
];
// Who follows whom: ten pairs inside a community, then five across.
export const LINKS: [number, number][] = [
	// The S, top to bottom.
	[0, 1],
	[1, 2],
	[2, 3],
	// The C, top to bottom.
	[4, 5],
	[5, 6],
	[6, 7],
	[9, 10],
	// The lighter follows: the other pairs that close up the S and the C.
	[0, 2],
	[1, 3],
	[5, 7],
	// From one community to another.
	[0, 8],
	[8, 4],
	[2, 5],
	[3, 9],
	[6, 10]
];
/**
 * How wide a follow is cut out of an outline: in the drawing's own units, and
 * the least it may be on the page, in pixels. A small mark would lose its
 * follows if they only shrank with it, so below a certain size they stop
 * getting thinner. The lighter ones stay well under the rest at any size.
 */
const FULL: [number, number] = [3.2, 1.2];
const LIGHTER: [number, number] = [1.2, 0.6];
/**
 * The cut of each follow, one of those two. A letter joins each of its
 * accounts to the next, so a follow inside a community that skips an account
 * is one of the lighter ones.
 */
export const CUT = LINKS.map(([u, v]) =>
	HOME[u][2] === HOME[v][2] && Math.abs(u - v) > 1 ? LIGHTER : FULL
);
const N = HOME.length;
const ACROSS = LINKS.filter(([u, v]) => HOME[u][2] !== HOME[v][2]);
/**
 * Which part of its community each account is in. A community need not stand
 * all in one place: the third has an account at the top right and two at the
 * bottom. A part is the accounts that follows inside a community join, and
 * each part has its own way out from the middle of the mark.
 */
export const PART: number[] = (() => {
	const part = HOME.map((_, i) => i);
	for (let changed = true; changed;) {
		changed = false;
		for (const [u, v] of LINKS) {
			if (HOME[u][2] !== HOME[v][2] || part[u] === part[v]) continue;
			part[u] = part[v] = Math.min(part[u], part[v]);
			changed = true;
		}
	}
	const found = [...new Set(part)];
	return part.map((p) => found.indexOf(p));
})();
// The middle of each part's accounts, and which way that is from the middle of the mark.
const MIDDLE = [...new Set(PART)].map((p) => {
	const own = HOME.filter((_, i) => PART[i] === p);
	return [0, 1].map((axis) => own.reduce((sum, account) => sum + account[axis], 0) / own.length);
});
export const OUTWARD = MIDDLE.map(([x, y]) => {
	const d = Math.hypot(x - CENTRE[0], y - CENTRE[1]);
	return [(x - CENTRE[0]) / d, (y - CENTRE[1]) / d];
});

/* ---------- The outlines ---------- */

const buf = {
	size: 0,
	land: new Float32Array(0),
	shore: new Float32Array(0),
	border: [new Float32Array(0), new Float32Array(0), new Float32Array(0)],
	field: new Float32Array(0),
	px: new Float32Array(0),
	py: new Float32Array(0),
	na: new Int32Array(0),
	nb: new Int32Array(0),
	seen: new Uint8Array(0)
};
function room(size: number) {
	if (size <= buf.size) return;
	buf.size = size;
	buf.land = new Float32Array(size);
	buf.shore = new Float32Array(size);
	buf.border = [0, 1, 2].map(() => new Float32Array(size));
	buf.field = new Float32Array(size);
	buf.px = new Float32Array(size * 2);
	buf.py = new Float32Array(size * 2);
	buf.na = new Int32Array(size * 2);
	buf.nb = new Int32Array(size * 2);
	buf.seen = new Uint8Array(size * 2);
}

const root4 = (v: number) => Math.sqrt(Math.sqrt(v));

/**
 * The three outlines as path strings.
 * X, Y: where the accounts are. W: each account's share of each community
 * (a row of three for each account). reach: how big each account's ground
 * is, 1 as a rule and 0 for one that is not there yet. step: how fine the
 * grid is.
 */
export function outlines(
	X: Float32Array,
	Y: Float32Array,
	W: Float32Array,
	reach: Float32Array,
	step: number,
	inset = INSET
): string[] {
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (let i = 0; i < N; i++) {
		if (reach[i] < 0.05) continue;
		// Accounts close together pool their ground, so the land reaches further out there.
		let crowd = 0;
		for (let j = 0; j < N; j++) {
			if (reach[j] < 0.05) continue;
			const q = (R * R) / ((X[i] - X[j]) ** 2 + (Y[i] - Y[j]) ** 2 + 0.01);
			crowd += Math.min(1, q * q);
		}
		const pad = R * reach[i] * root4(crowd) + 2 * step + 3;
		x0 = Math.min(x0, X[i] - pad);
		y0 = Math.min(y0, Y[i] - pad);
		x1 = Math.max(x1, X[i] + pad);
		y1 = Math.max(y1, Y[i] + pad);
	}
	if (x0 > x1) return ['', '', ''];
	// The grid stays put on whole steps, so it does not swim as the accounts move.
	x0 = Math.floor(x0 / step) * step;
	y0 = Math.floor(y0 / step) * step;
	const nx = Math.ceil((x1 - x0) / step) + 1;
	const ny = Math.ceil((y1 - y0) / step) + 1;
	const size = nx * ny;
	room(size);
	const { land, shore, border, field } = buf;

	// First, at every point of the grid: how far inside the land it is, and how
	// far inside each community's side of the borders.
	for (let j = 0; j < ny; j++) {
		const y = y0 + j * step;
		for (let i = 0; i < nx; i++) {
			const x = x0 + i * step;
			let s0 = 0;
			let s1 = 0;
			let s2 = 0;
			for (let p = 0; p < N; p++) {
				const rr = R * reach[p];
				if (rr < 0.5) continue;
				const dx = x - X[p];
				const dy = y - Y[p];
				const q = (rr * rr) / (dx * dx + dy * dy + 0.01);
				const f = q * q;
				s0 += W[p * 3] * f;
				s1 += W[p * 3 + 1] * f;
				s2 += W[p * 3 + 2] * f;
			}
			const at = j * nx + i;
			const all = s0 + s1 + s2;
			// A soft distance to the nearest account: 0 at the shore, more inland.
			land[at] = all > 1e-6 ? R * (1 - 1 / root4(all)) : -30 * R;
			if (land[at] < -3 * step - 1) {
				// Out at sea nothing is drawn, so the borders are not worked out.
				border[0][at] = border[1][at] = border[2][at] = -R;
				continue;
			}
			for (let k = 0; k < 3; k++) {
				const own = k === 0 ? s0 : k === 1 ? s1 : s2;
				const o1 = k === 0 ? s1 : s0;
				const o2 = k === 2 ? s1 : s2;
				// The stronger of the other two, taken softly so a three-way corner stays round.
				const rest = root4(o1 * o1 * o1 * o1 + o2 * o2 * o2 * o2);
				const mine = own > 1e-8 ? 1 / root4(own) : 99;
				const theirs = rest > 1e-8 ? 1 / root4(rest) : 99;
				border[k][at] = Math.max(-R, Math.min(R, (R * (theirs - mine)) / 2));
			}
		}
	}

	// Those are not true distances yet. Dividing by how fast a value changes
	// makes it one, near enough, close to where it crosses zero.
	const slope = (v: Float32Array, at: number) => {
		const across = v[at + 1] - v[at - 1];
		const down = v[at + nx] - v[at - nx];
		// Not Math.hypot, which is slower and draws the same: this is worked out at every point.
		return Math.max(Math.sqrt(across * across + down * down) / (2 * step), 0.25);
	};

	// Inland the land's value changes slowly and that guess runs short, so it is
	// trusted beside the shore only, and the rest is counted in from there.
	const far = 4 * R;
	shore.fill(far, 0, size);
	for (let j = 1; j < ny - 1; j++) {
		for (let i = 1; i < nx - 1; i++) {
			const at = j * nx + i;
			const v = land[at];
			const beside =
				v <= 0 ||
				land[at - 1] <= 0 ||
				land[at + 1] <= 0 ||
				land[at - nx] <= 0 ||
				land[at + nx] <= 0;
			shore[at] = beside ? v / slope(land, at) : far;
		}
	}
	for (let pass = 0; pass < 4; pass++) {
		for (let jj = 1; jj < ny - 1; jj++) {
			const j = pass & 1 ? ny - 1 - jj : jj;
			for (let ii = 1; ii < nx - 1; ii++) {
				const i = pass & 2 ? nx - 1 - ii : ii;
				const at = j * nx + i;
				if (land[at] <= 0) continue;
				const a = Math.min(shore[at - 1], shore[at + 1]);
				const b = Math.min(shore[at - nx], shore[at + nx]);
				const gap = Math.abs(a - b);
				const d =
					gap >= step
						? Math.min(a, b) + step
						: (a + b + Math.sqrt(2 * step * step - gap * gap)) / 2;
				if (d < shore[at]) shore[at] = d;
			}
		}
	}

	// An outline is where a community is `inset` inside both the shore and its borders.
	const paths: string[] = [];
	for (let k = 0; k < 3; k++) {
		const side = border[k];
		field.fill(-R, 0, size);
		for (let j = 1; j < ny - 1; j++) {
			for (let i = 1; i < nx - 1; i++) {
				const at = j * nx + i;
				const edge = Math.min(shore[at], R);
				if (edge < -2 * step) continue;
				const mine = side[at] / slope(side, at);
				// A smooth minimum of the two, which rounds the corner where they meet.
				const h = Math.max(ROUND - Math.abs(edge - mine), 0);
				field[at] = Math.min(edge, mine) - (h * h) / (4 * ROUND) - inset;
			}
		}
		paths.push(trace(field, nx, ny, x0, y0, step));
	}
	return paths;
}

/** Where a grid of values crosses zero, as closed smooth paths. */
function trace(
	v: Float32Array,
	nx: number,
	ny: number,
	x0: number,
	y0: number,
	step: number
): string {
	const { px, py, na, nb, seen } = buf;
	const total = nx * ny * 2;
	na.fill(-1, 0, total);
	nb.fill(-1, 0, total);
	seen.fill(0, 0, total);
	const ids: number[] = [];
	// Each side of a grid square the line crosses gets a point on it.
	const cross = (i: number, j: number, flat: boolean): number => {
		const at = j * nx + i;
		const id = at * 2 + (flat ? 0 : 1);
		if (!seen[id]) {
			seen[id] = 1;
			const a = v[at];
			const t = a / (a - (flat ? v[at + 1] : v[at + nx]));
			px[id] = x0 + (i + (flat ? t : 0)) * step;
			py[id] = y0 + (j + (flat ? 0 : t)) * step;
			ids.push(id);
		}
		return id;
	};
	const link = (p: number, q: number) => {
		if (na[p] < 0) na[p] = q;
		else nb[p] = q;
		if (na[q] < 0) na[q] = p;
		else nb[q] = p;
	};
	for (let j = 0; j < ny - 1; j++) {
		for (let i = 0; i < nx - 1; i++) {
			const at = j * nx + i;
			const code =
				(v[at] >= 0 ? 1 : 0) |
				(v[at + 1] >= 0 ? 2 : 0) |
				(v[at + nx + 1] >= 0 ? 4 : 0) |
				(v[at + nx] >= 0 ? 8 : 0);
			if (code === 0 || code === 15) continue;
			switch (code) {
				case 1:
				case 14:
					link(cross(i, j, false), cross(i, j, true));
					break;
				case 2:
				case 13:
					link(cross(i, j, true), cross(i + 1, j, false));
					break;
				case 4:
				case 11:
					link(cross(i + 1, j, false), cross(i, j + 1, true));
					break;
				case 8:
				case 7:
					link(cross(i, j + 1, true), cross(i, j, false));
					break;
				case 3:
				case 12:
					link(cross(i, j, false), cross(i + 1, j, false));
					break;
				case 6:
				case 9:
					link(cross(i, j, true), cross(i, j + 1, true));
					break;
				default: {
					// Two opposite corners inside: the middle says which way they join.
					const mid = v[at] + v[at + 1] + v[at + nx + 1] + v[at + nx] >= 0;
					if ((code === 5) === mid) {
						link(cross(i, j, false), cross(i, j + 1, true));
						link(cross(i, j, true), cross(i + 1, j, false));
					} else {
						link(cross(i, j, false), cross(i, j, true));
						link(cross(i + 1, j, false), cross(i, j + 1, true));
					}
				}
			}
		}
	}
	const n2 = (value: number) => Math.round(value * 100) / 100;
	let d = '';
	for (const start of ids) {
		if (seen[start] === 2) continue;
		const loop: number[] = [];
		let at = start;
		let from = -1;
		while (at >= 0 && seen[at] !== 2) {
			seen[at] = 2;
			loop.push(at);
			const to = na[at] !== from ? na[at] : nb[at];
			from = at;
			at = to;
		}
		const len = loop.length;
		if (len < 5) continue;
		// Through the middle of each side, bending at each point: smooth, and it never overshoots.
		const last = loop[len - 1];
		d += `M${n2((px[last] + px[loop[0]]) / 2)} ${n2((py[last] + py[loop[0]]) / 2)}`;
		for (let k = 0; k < len; k++) {
			const p = loop[k];
			const q = loop[(k + 1) % len];
			d += `Q${n2(px[p])} ${n2(py[p])} ${n2((px[p] + px[q]) / 2)} ${n2((py[p] + py[q]) / 2)}`;
		}
		d += 'Z';
	}
	return d;
}

/* ---------- Chance and timing ---------- */

/** A stream of numbers from 0 to 1 that is the same every time for the same seed. */
function dice(seed: number): Roll {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let v = Math.imul(a ^ (a >>> 15), a | 1);
		v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
		return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
	};
}
const anySeed = () => Math.floor(Math.random() * 2 ** 32);

function shuffled<T>(list: T[], roll: Roll): T[] {
	const out = [...list];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(roll() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}
/** Each one's place in an order: rank([2, 0, 1]) says 0 goes second, 1 third, 2 first. */
function rank(order: number[]): number[] {
	const at: number[] = [];
	order.forEach((who, n) => (at[who] = n));
	return at;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** How far through a stretch of time: 0 before `start`, 1 once `took` has gone by. */
const span = (age: number, start: number, took: number) => clamp((age - start) / took);
/** Slow, fast, slow. */
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
/** Fast at first, then settling. */
const settle = (t: number) => 1 - (1 - clamp(t)) ** 3;
/** Up past the mark and back to it. */
const bounce = (t: number) => {
	const u = clamp(t) - 1;
	return 1 + 2.70158 * u * u * u + 1.70158 * u * u;
};

/* ---------- Ways to arrive ---------- */

/** A direction to come in from, turned aside if it is too near the one to keep clear of. */
const clear = (angle: number, away: number | null) => {
	if (away === null) return angle;
	const off = Math.atan2(Math.sin(angle - away), Math.cos(angle - away));
	return Math.abs(off) >= 1.2 ? angle : away + (off < 0 ? -1.2 : 1.2);
};

const growLinks = (links: Timed[], age: number, mark: Mark) => {
	for (let l = 0; l < links.length; l++)
		mark.grow[l] = ease(span(age, links[l].start, links[l].took));
};
const lastOf = (links: Timed[]) => Math.max(...links.map((link) => link.start + link.took));

/*
 * Each of these draws its lots once, then answers for any moment of the
 * arrival: where every account is, how big it is, how open its hole is, and
 * how much of each follow is drawn.
 */
const ARRIVALS: Record<Arrival, (roll: Roll, away: number | null) => Plan> = {
	/** The accounts come in as rings from all sides and join into three communities. */
	gather(roll, away) {
		const swirl = (roll() < 0.3 ? 0 : (roll() - 0.5) * 1.8) * (away === null ? 1 : 0.5);
		const turn = rank(
			shuffled(
				HOME.map((_, i) => i),
				roll
			)
		);
		const gap = 0.04 + roll() * 0.04;
		const nodes = HOME.map(([x, y], i) => ({
			angle: clear(Math.atan2(y - CENTRE[1], x - CENTRE[0]) + (roll() - 0.5) * 1.2 + swirl, away),
			far: 38 + roll() * 18,
			start: turn[i] * gap,
			took: 0.7 + roll() * 0.25
		}));
		const links = LINKS.map(([u, v]) => ({
			start:
				Math.max(nodes[u].start + nodes[u].took, nodes[v].start + nodes[v].took) -
				0.15 +
				roll() * 0.15,
			took: 0.3
		}));
		return {
			length: lastOf(links) + 0.6,
			place(age, mark) {
				for (let i = 0; i < N; i++) {
					const { angle, far, start, took } = nodes[i];
					const u = span(age, start, took);
					const left = 1 - settle(u);
					const a = angle - swirl * (1 - left);
					mark.TX[i] = HOME[i][0] + Math.cos(a) * far * left;
					mark.TY[i] = HOME[i][1] + Math.sin(a) * far * left;
					mark.size[i] = mark.open[i] = ease(u / 0.28);
				}
				growLinks(links, age, mark);
			}
		};
	},

	/** The communities arrive part by part, each from its own direction, settle side by side, then open. */
	dock(roll, away) {
		const turn = rank(shuffled([0, 1, 2], roll));
		const twist = (roll() - 0.5) * 1.4;
		const gap = 0.1 + roll() * 0.1;
		const far = 44 + roll() * 16;
		const unfold = 0.55;
		const groups = OUTWARD.map(([x, y], p) => {
			const angle = clear(Math.atan2(y, x) + twist + (roll() - 0.5) * 0.5, away);
			// The parts of a community set off together.
			const start = turn[HOME[PART.indexOf(p)][2]] * gap;
			const took = 0.7 + roll() * 0.2;
			// A flight is all but over well before its time is up, so the opening starts then.
			return {
				dx: Math.cos(angle),
				dy: Math.sin(angle),
				start,
				took,
				open: start + took * 0.62 + roll() * 0.12
			};
		});
		const links = LINKS.map(([u, v]) => {
			const a = groups[PART[u]];
			const b = groups[PART[v]];
			return {
				start: (a === b ? a.open + 0.25 : Math.max(a.open, b.open) + unfold - 0.1) + roll() * 0.12,
				took: 0.3
			};
		});
		return {
			length: lastOf(links) + 0.6,
			place(age, mark) {
				for (let i = 0; i < N; i++) {
					const p = PART[i];
					const group = groups[p];
					const flown = span(age, group.start, group.took);
					const away = far * (1 - settle(flown));
					const out = ease(span(age, group.open, unfold));
					const apart = 0.5 + 0.5 * out;
					mark.TX[i] = MIDDLE[p][0] + (HOME[i][0] - MIDDLE[p][0]) * apart + group.dx * away;
					mark.TY[i] = MIDDLE[p][1] + (HOME[i][1] - MIDDLE[p][1]) * apart + group.dy * away;
					mark.size[i] = ease(flown / 0.3) * (0.94 + 0.06 * out);
					mark.open[i] = ease(span(age, group.open + 0.12, unfold - 0.12));
				}
				growLinks(links, age, mark);
			}
		};
	},

	/** One account is there first. The rest grow out of it along the follows. */
	bud(roll) {
		const seed = Math.floor(roll() * N);
		const beat = 0.24 + roll() * 0.08;
		const took = 0.5;
		const start = HOME.map(() => -1);
		const parent = HOME.map(() => -1);
		const stem = HOME.map(() => -1);
		const order = [seed];
		start[seed] = 0;
		for (let n = 0; n < order.length; n++) {
			const u = order[n];
			for (const l of shuffled(
				LINKS.map((_, index) => index),
				roll
			)) {
				const [a, b] = LINKS[l];
				if (a !== u && b !== u) continue;
				const v = a + b - u;
				if (start[v] >= 0) continue;
				start[v] = start[u] + (u === seed ? 0.1 : 0) + beat * (0.8 + roll() * 0.5);
				parent[v] = u;
				stem[v] = l;
				order.push(v);
			}
		}
		// The follow an account grew along is there from the start. The others are drawn once both ends are.
		const links = LINKS.map(([u, v], l) =>
			stem[u] === l || stem[v] === l
				? { start: -1, took: 0.01 }
				: { start: Math.max(start[u], start[v]) + took + roll() * 0.2, took: 0.3 }
		);
		return {
			length: Math.max(lastOf(links), ...start.map((s) => s + took)) + 0.6,
			place(age, mark) {
				for (const i of order) {
					const from = parent[i];
					if (from < 0) {
						mark.TX[i] = HOME[i][0];
						mark.TY[i] = HOME[i][1];
						mark.size[i] = mark.open[i] = bounce(span(age, 0, 0.38));
						continue;
					}
					const u = span(age, start[i], took);
					const e = settle(u);
					mark.TX[i] = mark.TX[from] + (HOME[i][0] - mark.TX[from]) * e;
					mark.TY[i] = mark.TY[from] + (HOME[i][1] - mark.TY[from]) * e;
					mark.size[i] = mark.open[i] = ease(u / 0.45);
				}
				growLinks(links, age, mark);
			}
		};
	},

	/** The accounts appear in place one by one, and the outlines form around them. */
	pop(roll) {
		const style = Math.floor(roll() * 3);
		const angle = roll() * Math.PI * 2;
		const first = rank(shuffled([0, 1, 2], roll));
		// In no order, in a sweep across the mark, or one community after another.
		const key = HOME.map(([x, y, k]) =>
			style === 0
				? roll()
				: style === 1
					? x * Math.cos(angle) + y * Math.sin(angle)
					: first[k] * 10 + roll()
		);
		const turn = rank(HOME.map((_, i) => i).sort((a, b) => key[a] - key[b]));
		const gap = 0.07 + roll() * 0.04;
		const start = turn.map((n) => n * gap);
		const links = LINKS.map(([u, v]) => ({
			start: Math.max(start[u], start[v]) + 0.3 + roll() * 0.1,
			took: 0.28
		}));
		return {
			length: lastOf(links) + 0.5,
			place(age, mark) {
				for (let i = 0; i < N; i++) {
					mark.TX[i] = HOME[i][0];
					mark.TY[i] = HOME[i][1];
					mark.size[i] = mark.open[i] = bounce(span(age, start[i], 0.42));
				}
				growLinks(links, age, mark);
			}
		};
	}
};

/* ---------- One mark, and how it moves ---------- */

export class Mark {
	cfg: Habits;
	X = new Float32Array(N);
	Y = new Float32Array(N);
	VX = new Float32Array(N);
	VY = new Float32Array(N);
	/** Where each account means to be. */
	TX = new Float32Array(N);
	TY = new Float32Array(N);
	/** Each account's share of each community: a row of three for each account. */
	W = new Float32Array(N * 3);
	reach = new Float32Array(N);
	/** How much of each account is there yet, and how open its hole is. */
	size = new Float32Array(N);
	open = new Float32Array(N);
	swell = new Float32Array(N);
	blink = new Float32Array(N);
	/** How much of each follow is drawn, and from which end. */
	grow = new Float32Array(LINKS.length);
	flip = LINKS.map(() => false);
	views: View[] = [];
	step = 2.5;
	last: Record<Slot, string> = { arrive: '', rest: '', point: '', press: '' };
	/** What it is doing, for anyone who wants to say so. */
	now: Record<Slot, string> = { arrive: '', rest: '', point: '', press: '' };
	t = 0;
	roll: Roll;
	/** Called when something has happened that needs the mark drawn again. */
	onstir: (() => void) | null = null;
	rhythm: Wave[] = [];
	tide: Wave[] = [];
	swing = 1;
	breath = { from: 0, rate: 1.3, deep: 0.12, lag: [0, 0, 0], part: [1, 1, 1] };
	pointer = { over: false, down: false, x: 49, y: 49 };
	pointing: { kind: Answer | ''; gain: number; wide: number; twist: number } | null = null;
	poke: { x: number; y: number; until: number } | null = null;
	clench: { start: number; took: number; deep: number } | null = null;
	rings: { x: number; y: number; t: number; speed: number; force: number }[] = [];
	trip: {
		mover: number;
		host: number;
		start: number;
		out: number;
		stay: number;
		deep: number;
	} | null = null;
	hop: {
		from: number;
		to: number;
		start: number;
		left: number;
		before: number;
		pace: number;
	} | null = null;
	plan: (Plan & { start: number }) | null = null;
	act: { kind: Idle; until: number; drift: boolean } | null = null;
	level = { drift: 0, breathe: 0, wait: 0 };
	/** Whether the page is waiting for something. */
	waiting = false;
	/** How it waits: since when, how fast the turns go round, which way, and how far a turn reaches. */
	round = { from: 0, rate: 4.6, way: 1, first: 0, step: 5.5, swell: 0.17 };
	nextTrip = 0;
	nextHop = 0;
	nextAct = 0;
	stale = true;

	constructor(cfg: Partial<Habits> = {}, seed = anySeed()) {
		this.cfg = {
			arrive: [],
			rest: [],
			point: [],
			press: [],
			turns: false,
			amount: 1,
			slow: 1,
			away: null,
			...cfg
		};
		this.roll = dice(seed);
		this.sway();
		this.inhale();
		this.rest();
	}

	between(a: number, b: number): number {
		return a + this.roll() * (b - a);
	}

	/** One of a list, and not the one it was last time if there is another. */
	choose<K extends string>(slot: Slot, pool: K[]): K | '' {
		if (!pool.length) return '';
		const fresh = pool.length > 1 ? pool.filter((kind) => kind !== this.last[slot]) : pool;
		return (this.last[slot] = fresh[Math.floor(this.roll() * fresh.length)]);
	}

	/** A new visit: every lot is drawn again, and the mark arrives. */
	visit(seed = anySeed()) {
		this.roll = dice(seed);
		this.sway();
		this.inhale();
		this.rest();
		this.arrive();
		this.onstir?.();
	}

	/** Back to how the mark stands when nothing is happening. */
	rest() {
		for (let i = 0; i < N; i++) {
			this.X[i] = HOME[i][0];
			this.Y[i] = HOME[i][1];
			this.VX[i] = this.VY[i] = 0;
			this.size[i] = this.open[i] = this.reach[i] = 1;
			this.swell[i] = this.blink[i] = 0;
			for (let k = 0; k < 3; k++) this.W[i * 3 + k] = HOME[i][2] === k ? 1 : 0;
		}
		this.grow.fill(1);
		this.t = 0;
		this.pointer = { over: false, down: false, x: 49, y: 49 };
		this.pointing = null;
		this.poke = null;
		this.clench = null;
		this.rings = [];
		this.trip = null;
		this.hop = null;
		this.plan = null;
		this.act = null;
		this.level = { drift: 0, breathe: 0, wait: 0 };
		this.nextTrip = this.between(1.2, 2.4);
		this.nextHop = this.between(0.5, 1.2);
		this.nextAct = this.between(0.8, 1.8);
		this.now.arrive = this.now.rest = this.now.point = this.now.press = '';
		this.stale = true;
	}

	/* The lots that give each behaviour its own character. */

	/** How each account, and each community as a whole, wanders. */
	sway() {
		const wave = (low: number, high: number): Wave => [
			this.between(low, high),
			this.between(low, high),
			this.roll() * 6.28,
			this.roll() * 6.28
		];
		this.rhythm = HOME.map(() => wave(0.42, 0.95));
		this.tide = [0, 1, 2].map(() => wave(0.28, 0.6));
		this.swing = this.between(0.85, 1.2);
	}

	/** How the communities breathe: in turn, all together, or one alone. */
	inhale() {
		const style = this.roll();
		const turn = rank(shuffled([0, 1, 2], this.roll));
		const alone = Math.floor(this.roll() * 3);
		this.breath = {
			from: this.t,
			rate: this.between(1.0, 1.6),
			deep: this.between(0.09, 0.14),
			lag: turn.map((n) => (style < 0.55 ? n * 2.1 : 0)),
			part: [0, 1, 2].map((k) => (style > 0.8 ? (k === alone ? 1.25 : 0) : 1))
		};
	}

	/** Something sets off along the follows, from this account or from any. */
	startHop(from = Math.floor(this.roll() * N)) {
		this.hop = {
			from,
			to: from,
			start: this.t,
			left: 3 + Math.floor(this.roll() * 5),
			before: -1,
			pace: this.between(0.36, 0.56)
		};
		this.land(from);
	}

	/** One account sets off along a follow to the community at its other end. */
	startTrip() {
		const [u, v] = ACROSS[Math.floor(this.roll() * ACROSS.length)];
		const [mover, host] = this.roll() < 0.5 ? [u, v] : [v, u];
		this.trip = {
			mover,
			host,
			start: this.t,
			out: this.between(1.1, 1.5),
			stay: this.between(2.2, 4),
			deep: this.between(15, 19)
		};
	}

	/* What people do to it. */

	point(at: Point | null, over: boolean, down: boolean) {
		// Each time a pointer comes, the mark answers in a way drawn afresh.
		if (over && !this.pointer.over) this.meet();
		this.pointer.over = over;
		this.pointer.down = over && down;
		if (at) [this.pointer.x, this.pointer.y] = at;
		this.onstir?.();
	}

	meet() {
		const kind = this.choose('point', this.cfg.point);
		this.pointing = {
			kind,
			gain: this.between(0.85, 1.2),
			wide: this.between(0.85, 1.2),
			twist: (this.roll() < 0.5 ? -1 : 1) * this.between(0.05, 0.15)
		};
		if (kind) this.now.point = kind;
	}

	press(at: Point, held: boolean) {
		const c = this.cfg;
		if (c.arrive.length && !c.rest.length && !c.point.length && !c.press.length)
			return this.arrive();
		const kind = this.choose('press', c.press);
		if (kind === 'ripple') {
			const speed = this.between(80, 112);
			const force = this.between(370, 480);
			this.rings.push({ x: at[0], y: at[1], t: this.t, speed, force });
			// Now and then a second, weaker ring follows the first.
			if (this.roll() < 0.3)
				this.rings.push({
					x: at[0],
					y: at[1],
					t: this.t + this.between(0.16, 0.24),
					speed,
					force: force * 0.6
				});
		} else if (kind === 'squeeze') {
			this.clench = { start: this.t, took: this.between(0.5, 0.75), deep: this.between(3, 4.5) };
		} else if (kind === 'signal') {
			let near = 0;
			for (let i = 1; i < N; i++) {
				if (
					Math.hypot(this.X[i] - at[0], this.Y[i] - at[1]) <
					Math.hypot(this.X[near] - at[0], this.Y[near] - at[1])
				)
					near = i;
			}
			this.startHop(near);
		} else if (c.point.length && !held) {
			// A quick tap or a key has no pointer to follow, so stand in for one for a moment.
			this.meet();
			this.poke = { x: at[0], y: at[1], until: this.t + 0.55 };
		}
		if (kind) this.now.press = kind;
		this.onstir?.();
	}

	arrive(kind: Arrival | '' = this.choose('arrive', this.cfg.arrive)) {
		if (!kind) return;
		this.trip = this.hop = this.act = this.clench = null;
		this.rings = [];
		for (let i = 0; i < N; i++) {
			for (let k = 0; k < 3; k++) this.W[i * 3 + k] = HOME[i][2] === k ? 1 : 0;
		}
		this.plan = { start: this.t, ...ARRIVALS[kind](this.roll, this.cfg.away) };
		// Which end each follow is drawn from.
		for (let l = 0; l < LINKS.length; l++) this.flip[l] = this.roll() < 0.5;
		this.plan.place(0, this);
		for (let i = 0; i < N; i++) {
			this.X[i] = this.TX[i];
			this.Y[i] = this.TY[i];
			this.VX[i] = this.VY[i] = 0;
		}
		this.now.arrive = kind;
		this.stale = true;
		this.onstir?.();
	}

	/**
	 * Whether everything it is doing is slow: drifting, breathing, or an
	 * account staying where it went. Arriving, waiting, a signal, an account on
	 * its way and any answer to a person are not.
	 */
	get gentle(): boolean {
		return (
			!this.plan &&
			!this.waiting &&
			!this.level.wait &&
			!this.pointer.over &&
			!this.poke &&
			!this.clench &&
			!this.rings.length &&
			!this.hop &&
			this.VX.every((v, i) => Math.hypot(v, this.VY[i]) < GENTLE)
		);
	}

	/** How long until it next means to do something by itself, in seconds. */
	quiet() {
		const c = this.cfg;
		if (this.waiting) return 0;
		if (!c.rest.length) return Infinity;
		if (c.turns) return Math.max(0, this.nextAct - this.t);
		const next = Math.min(
			c.rest.includes('signal') ? this.nextHop : Infinity,
			c.rest.includes('visit') ? this.nextTrip : Infinity
		);
		return Math.max(0, next - this.t);
	}

	/** Time that went by while nobody was looking. */
	pass(seconds: number) {
		this.t += seconds;
	}

	/** Something has changed around the mark, a new room say: it does one of its things soon. */
	nudge() {
		if (!this.plan && !this.act)
			this.nextAct = Math.min(this.nextAct, this.t + this.between(0.3, 0.9));
		this.onstir?.();
	}

	/**
	 * The page is waiting for something, or has stopped waiting. While it waits
	 * the communities take turns stepping out from the middle and swelling,
	 * round and round, and nothing else is begun. A community in two parts
	 * steps out both ways at once. A mark that is still arriving finishes
	 * arriving first. When the wait is over every account lights once, and the
	 * mark settles to how it is drawn.
	 *
	 * `sudden` puts it straight into its stride, for a mark that is on the page
	 * only to wait.
	 */
	wait(on: boolean, sudden = false) {
		if (on === this.waiting) return;
		this.waiting = on;
		if (on) {
			this.round = {
				from: this.t,
				rate: (2 * Math.PI) / this.between(1.25, 1.5),
				way: this.roll() < 0.5 ? -1 : 1,
				first: Math.floor(this.roll() * 3),
				step: this.between(5, 6.2),
				swell: this.between(0.15, 0.19)
			};
			if (sudden) this.level.wait = 1;
		} else {
			// Only a wait that had got going is marked as over. A brief one just ebbs.
			if (this.level.wait > 0.6) for (let i = 0; i < N; i++) this.land(i);
			this.nextAct = this.t + this.between(1.6, 3);
		}
		this.onstir?.();
	}

	/** How far out community `k` is on its turn: 1 at the height of it, 0 between turns. */
	turn(k: number): number {
		const { from, rate, way, first } = this.round;
		const phase = (this.t - from) * rate - (way * (((k - first + 3) % 3) * 2 * Math.PI)) / 3;
		const up = (1 + Math.cos(phase)) / 2;
		return up * up;
	}

	/* One step of time. Returns whether anything moved. */

	tick(dt: number): boolean {
		const c = this.cfg;
		const amount = c.amount;
		const t = (this.t += dt);
		const { X, Y, VX, VY, TX, TY, W } = this;
		let busy = this.stale;

		// Where each account means to be.
		for (let i = 0; i < N; i++) {
			TX[i] = HOME[i][0];
			TY[i] = HOME[i][1];
		}

		// Arriving: the plan says where everyone is, how big, and which follows are drawn yet.
		if (this.plan) {
			busy = true;
			const age = t - this.plan.start;
			if (age < this.plan.length) {
				this.plan.place(age, this);
			} else {
				this.plan = null;
				this.size.fill(1);
				this.open.fill(1);
				this.grow.fill(1);
				this.nextAct = t + this.between(1.2, 2.4);
				this.nextHop = t + this.between(0.6, 1.4);
				this.nextTrip = t + this.between(1.2, 2.4);
			}
		}

		// At rest: one thing at a time with quiet between, or everything allowed at once.
		const idle = !this.plan && !this.pointer.over && !this.poke && !this.waiting;
		let drift = false;
		let breathe = false;
		if (c.turns) {
			if (this.act) {
				const { kind, until } = this.act;
				if (kind === 'signal' ? !this.hop : kind === 'visit' ? !this.trip : t > until) {
					this.act = null;
					this.nextAct = t + this.between(2.4, 5.5) * c.slow;
				}
			} else if (idle && c.rest.length && t > this.nextAct) {
				const kind = this.choose('rest', c.rest);
				// Drift sometimes keeps another one company.
				const withDrift = kind === 'drift' || (c.rest.includes('drift') && this.roll() < 0.3);
				let until = Infinity;
				if (kind === 'drift') until = t + this.between(7, 12);
				if (kind === 'breathe') {
					this.inhale();
					until = t + ((2 * Math.PI) / this.breath.rate) * this.between(1.6, 2.6);
				}
				if (kind === 'signal') this.startHop();
				if (kind === 'visit') this.startTrip();
				if (withDrift && this.level.drift < 0.02) this.sway();
				if (kind) this.act = { kind, until, drift: withDrift };
			}
			if (this.act) busy = true;
			drift = !!this.act && this.act.drift;
			breathe = !!this.act && this.act.kind === 'breathe';
			this.now.rest = !this.act
				? ''
				: this.act.drift && this.act.kind !== 'drift'
					? `${this.act.kind} + drift`
					: this.act.kind;
		} else {
			drift = c.rest.includes('drift');
			breathe = c.rest.includes('breathe');
			if (!this.plan && c.rest.includes('signal') && !this.hop && t > this.nextHop) this.startHop();
			if (!this.plan && c.rest.includes('visit') && !this.trip && t > this.nextTrip)
				this.startTrip();
			this.now.rest = c.rest.join(' + ');
		}
		// Drift and Breathe come and go gently.
		const toward = 1 - Math.exp(-dt / 0.45);
		this.level.drift += ((drift ? 1 : 0) - this.level.drift) * toward;
		this.level.breathe += ((breathe ? 1 : 0) - this.level.breathe) * toward;

		// Waiting: each community in turn steps out from the middle, round and round.
		// It comes on quickly, so a wait is seen at once, and goes a little slower.
		const wait = this.waiting && !this.plan;
		this.level.wait +=
			((wait ? 1 : 0) - this.level.wait) * (1 - Math.exp(-dt / (wait ? 0.22 : 0.3)));
		const out = [0, 0, 0];
		if (this.level.wait > 0.004) {
			busy = true;
			for (let k = 0; k < 3; k++) out[k] = this.turn(k) * this.level.wait * amount;
			for (let i = 0; i < N; i++) {
				const by = this.round.step * out[HOME[i][2]];
				TX[i] += OUTWARD[PART[i]][0] * by;
				TY[i] += OUTWARD[PART[i]][1] * by;
			}
		} else if (!wait) {
			this.level.wait = 0;
		}

		// Visit: one account goes along a follow to the community at its other end.
		if (this.trip) {
			busy = true;
			const { mover, host, start, out, stay, deep } = this.trip;
			const age = t - start;
			const s =
				age < out ? ease(age / out) : age < out + stay ? 1 : 1 - ease((age - out - stay) / out);
			const dx = HOME[host][0] - HOME[mover][0];
			const dy = HOME[host][1] - HOME[mover][1];
			const length = Math.hypot(dx, dy);
			const travel = Math.max(length - deep, 6);
			TX[mover] += (dx / length) * travel * s;
			TY[mover] += (dy / length) * travel * s;
			const joined = ease((s - 0.25) / 0.5);
			for (let k = 0; k < 3; k++) W[mover * 3 + k] = 0;
			W[mover * 3 + HOME[mover][2]] = 1 - joined;
			W[mover * 3 + HOME[host][2]] += joined;
			if (age > out * 2 + stay) {
				this.trip = null;
				this.nextTrip = t + this.between(2.2, 3.6) * c.slow;
			}
		}

		// Drift: each account wanders to its own rhythm, and each community to a slower one.
		if (this.level.drift > 0.004) {
			busy = true;
			const by = amount * this.swing * this.level.drift;
			for (let i = 0; i < N; i++) {
				const [f1, f2, p1, p2] = this.rhythm[i];
				const [g1, g2, q1, q2] = this.tide[HOME[i][2]];
				TX[i] +=
					by *
					(1.5 * (Math.sin(t * f1 + p1) + 0.45 * Math.sin(t * f2 * 2.3 + p2)) +
						1.1 * Math.sin(t * g1 + q1));
				TY[i] +=
					by *
					(1.5 * (Math.sin(t * f2 + p2) + 0.45 * Math.sin(t * f1 * 2.1 + p1)) +
						1.1 * Math.sin(t * g2 + q2));
			}
		}

		// The pointer, or a stand-in for it after a tap.
		if (this.poke && t > this.poke.until) this.poke = null;
		const p = this.pointer.over ? this.pointer : this.poke;
		const how = this.pointing;
		if (p && how && how.kind && c.point.includes(how.kind)) {
			busy = true;
			const hard = this.pointer.over && this.pointer.down;
			const cos = Math.cos(hard ? 0 : how.twist);
			const sin = Math.sin(hard ? 0 : how.twist);
			for (let i = 0; i < N; i++) {
				const dx = p.x - HOME[i][0];
				const dy = p.y - HOME[i][1];
				const d = Math.hypot(dx, dy) || 1;
				if (how.kind === 'lean') {
					const pull = Math.min(
						d * 0.7,
						((hard ? 8 : 5.6) * amount * how.gain) / (1 + (d / (50 * how.wide)) ** 2)
					);
					TX[i] += (dx / d) * pull;
					TY[i] += (dy / d) * pull;
				} else if (how.kind === 'shy') {
					const push =
						(hard ? 11 : 8.5) * amount * how.gain * Math.exp(-((d / (21 * how.wide)) ** 2));
					TX[i] -= (dx / d) * push;
					TY[i] -= (dy / d) * push;
				} else {
					// Spread: the communities move apart with a slight turn. Pressing squeezes them together.
					const [ux, uy] = OUTWARD[PART[i]];
					const by = (hard ? -3.4 : 7 * how.gain) * amount;
					const hx = HOME[i][0] - CENTRE[0];
					const hy = HOME[i][1] - CENTRE[1];
					TX[i] += ux * by + (hx * cos - hy * sin - hx) * amount;
					TY[i] += uy * by + (hx * sin + hy * cos - hy) * amount;
				}
			}
		}

		// Squeeze: a press draws the communities together for a moment.
		if (this.clench) {
			const u = (t - this.clench.start) / this.clench.took;
			if (u >= 1) {
				this.clench = null;
			} else {
				busy = true;
				const by = -this.clench.deep * amount * Math.sin(Math.PI * u);
				for (let i = 0; i < N; i++) {
					TX[i] += OUTWARD[PART[i]][0] * by;
					TY[i] += OUTWARD[PART[i]][1] * by;
				}
			}
		}

		// Springs carry each account to where it means to be. Ripples shove it on the way.
		const stiff = 90;
		const drag = 8.2;
		const steps = Math.max(1, Math.ceil(dt / 0.008));
		const h = dt / steps;
		this.rings = this.rings.filter((ring) => t - ring.t < 1.5);
		if (this.rings.length) busy = true;
		for (let i = 0; i < N; i++) this.swell[i] *= Math.exp(-dt * 7);
		for (let s = 0; s < steps; s++) {
			for (let i = 0; i < N; i++) {
				let ax = stiff * (TX[i] - X[i]) - drag * VX[i];
				let ay = stiff * (TY[i] - Y[i]) - drag * VY[i];
				for (const ring of this.rings) {
					const age = t - ring.t;
					if (age < 0) continue;
					const dx = X[i] - ring.x;
					const dy = Y[i] - ring.y;
					const d = Math.hypot(dx, dy) || 1;
					const wave = Math.exp(-(((d - ring.speed * age) / 9) ** 2)) * (1 - age / 1.5);
					ax += (dx / d) * ring.force * amount * wave;
					ay += (dy / d) * ring.force * amount * wave;
					this.swell[i] = Math.max(this.swell[i], 0.1 * amount * wave);
				}
				VX[i] += ax * h;
				VY[i] += ay * h;
				X[i] += VX[i] * h;
				Y[i] += VY[i] * h;
			}
		}
		let moving = 0;
		for (let i = 0; i < N; i++) {
			moving = Math.max(moving, Math.abs(VX[i]), Math.abs(VY[i]), Math.abs(TX[i] - X[i]) * 4);
		}
		if (moving > 0.04) busy = true;

		// Signal: something hops along the follows, and each account lights as it lands.
		if (this.hop) {
			busy = true;
			if (t - this.hop.start >= this.hop.pace) {
				const { to, before } = this.hop;
				if (to !== this.hop.from) this.land(to);
				const ways = LINKS.filter(([u, v]) => (u === to || v === to) && u + v - to !== before).map(
					([u, v]) => u + v - to
				);
				if (this.hop.left > 0 && ways.length) {
					this.hop = {
						...this.hop,
						from: to,
						to: ways[Math.floor(this.roll() * ways.length)],
						start: t,
						left: this.hop.left - 1,
						before: to
					};
				} else {
					this.hop = null;
					this.nextHop = t + this.between(1.3, 2.4) * c.slow;
				}
			}
		}
		for (let i = 0; i < N; i++) {
			if (this.blink[i] > 0) {
				this.blink[i] = Math.max(0, this.blink[i] - dt / 0.75);
				busy = true;
			}
		}

		// Breathe, and the little swell a ripple or a signal leaves.
		const air = this.level.breathe > 0.004 ? this.breath : null;
		if (air) busy = true;
		for (let i = 0; i < N; i++) {
			const k = HOME[i][2];
			const breath = air
				? air.deep *
					air.part[k] *
					amount *
					this.level.breathe *
					Math.sin((t - air.from) * air.rate - air.lag[k])
				: 0;
			this.reach[i] = this.size[i] * (1 + breath + this.swell[i] + this.round.swell * out[k]);
		}

		if (busy) this.draw();
		this.stale = false;
		return busy;
	}

	land(i: number) {
		this.blink[i] = 1;
		this.swell[i] = Math.max(this.swell[i], 0.09 * this.cfg.amount);
	}

	/* Putting it on the page. */

	/**
	 * Take over a drawing of the mark that is already on the page, the one
	 * Logo.svelte renders. Returns what lets go of it again.
	 * `step` is how finely the outlines are worked out, in the drawing's own units.
	 */
	attach(svg: SVGSVGElement, step = 2.5): () => void {
		const all = <T extends Element>(selector: string) => [...svg.querySelectorAll<T>(selector)];
		const view: View = {
			cuts: all<SVGPathElement>('.cuts path'),
			least: all<SVGPathElement>('.least path'),
			holes: all<SVGCircleElement>('mask circle'),
			dots: all<SVGCircleElement>('.pulse circle:not(.bead)'),
			bead: all<SVGCircleElement>('.bead')[0],
			ties: all<SVGPathElement>('.ties')[0],
			hulls: all<SVGPathElement>('.hull'),
			width: LINKS.map(() => -1),
			floor: LINKS.map(() => -1)
		};
		// A follow that is half drawn ends round.
		view.ties.setAttribute('stroke-linecap', 'round');
		this.views.push(view);
		this.step = Math.min(this.step, step);
		this.stale = true;
		return () => {
			this.views = this.views.filter((one) => one !== view);
		};
	}

	/**
	 * Let people point at the mark and press it. `hit` is what they point at,
	 * and `svg` is the drawing their pointer is measured against. Returns what
	 * stops listening.
	 */
	listen(hit: Element, svg: SVGSVGElement): () => void {
		const at = (event: PointerEvent): Point => {
			const box = svg.getBoundingClientRect();
			return [
				5 + ((event.clientX - box.left) / box.width) * 88,
				5 + ((event.clientY - box.top) / box.height) * 88
			];
		};
		const stops: (() => void)[] = [];
		const on = (type: string, listener: (event: PointerEvent) => void) => {
			const heard = listener as EventListener;
			hit.addEventListener(type, heard);
			stops.push(() => hit.removeEventListener(type, heard));
		};
		let held = 0;
		on('pointerenter', (event) => {
			if (event.pointerType === 'mouse') this.point(at(event), true, false);
		});
		on('pointermove', (event) => {
			if (event.pointerType === 'mouse' || this.pointer.down)
				this.point(at(event), true, this.pointer.down);
		});
		on('pointerdown', (event) => {
			held = performance.now();
			this.point(at(event), true, true);
		});
		on('pointerup', (event) => this.point(at(event), event.pointerType === 'mouse', false));
		on('pointercancel', () => this.point(null, false, false));
		on('pointerleave', () => this.point(null, false, false));
		on('click', (event) => {
			const keyed = event.detail === 0;
			const long = !keyed && performance.now() - held > 350;
			this.press(keyed ? [62, 40] : at(event), long || (!keyed && this.pointer.over));
		});
		return () => {
			for (const stop of stops) stop();
			this.point(null, false, false);
		};
	}

	draw() {
		const { X, Y, W, open, grow } = this;
		const [a, b, c] = outlines(X, Y, W, this.reach, this.step);
		const n1 = (value: number) => Math.round(value * 10) / 10;
		const n2 = (value: number) => Math.round(value * 100) / 100;
		let ties = '';
		const cuts: string[] = [];
		const widths: number[] = [];
		const floors: number[] = [];
		for (let l = 0; l < LINKS.length; l++) {
			const [u, v] = this.flip[l] ? [LINKS[l][1], LINKS[l][0]] : LINKS[l];
			const g = grow[l];
			const d =
				g > 0.01
					? `M${n1(X[u])} ${n1(Y[u])}L${n1(X[u] + (X[v] - X[u]) * g)} ${n1(Y[u] + (Y[v] - Y[u]) * g)}`
					: '';
			ties += d;
			cuts.push(d);
			// A follow is cut out of an outline only as far as both ends are in the same community.
			let same = 0;
			for (let k = 0; k < 3; k++) same += W[u * 3 + k] * W[v * 3 + k];
			const cut = same * Math.min(1, open[u], open[v]);
			widths.push(n1(CUT[l][0] * cut));
			floors.push(n2(CUT[l][1] * cut));
		}
		// What is on its way from one account to the next, if anything is.
		const hop = this.hop && this.hop.to !== this.hop.from ? this.hop : null;
		const along = hop ? ease((this.t - hop.start) / hop.pace) : 0;
		const bead = hop
			? [
					X[hop.from] + (X[hop.to] - X[hop.from]) * along,
					Y[hop.from] + (Y[hop.to] - Y[hop.from]) * along,
					2.3
				]
			: [0, 0, 0];
		for (const view of this.views) {
			view.hulls[0].setAttribute('d', a);
			view.hulls[1].setAttribute('d', b);
			view.hulls[2].setAttribute('d', c);
			view.ties.setAttribute('d', ties);
			for (let l = 0; l < LINKS.length; l++) {
				view.cuts[l].setAttribute('d', cuts[l]);
				if (view.width[l] !== widths[l]) {
					view.width[l] = widths[l];
					view.cuts[l].setAttribute('stroke-width', String(widths[l]));
				}
				// The same follow again, at the least it may be on the page.
				view.least[l].setAttribute('d', cuts[l]);
				if (view.floor[l] !== floors[l]) {
					view.floor[l] = floors[l];
					view.least[l].setAttribute('stroke-width', String(floors[l]));
				}
			}
			for (let i = 0; i < N; i++) {
				// An account that something has just reached: a dot that swells in its hole and goes.
				const lit = Math.sin(Math.PI * Math.min(1, this.blink[i] * 1.15));
				view.dots[i].setAttribute('cx', String(n1(X[i])));
				view.dots[i].setAttribute('cy', String(n1(Y[i])));
				view.dots[i].setAttribute('r', String(n1(3.7 * Math.sqrt(Math.max(lit, 0)))));
				view.holes[i].setAttribute('cx', String(n2(X[i])));
				view.holes[i].setAttribute('cy', String(n2(Y[i])));
				view.holes[i].setAttribute('r', String(n2(Math.max(0, HOLE * open[i]))));
			}
			view.bead.setAttribute('cx', String(n1(bead[0])));
			view.bead.setAttribute('cy', String(n1(bead[1])));
			view.bead.setAttribute('r', String(bead[2]));
		}
	}
}

/**
 * Keeps a mark going: a frame at a time while something is happening, and
 * asleep until the next thing is due while nothing is. What is slow looks the
 * same drawn half as often, so it is, since working out the outlines is most
 * of what an open page does. Returns what stops it.
 */
export function run(mark: Mark): () => void {
	let frame = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let last = 0;
	const wake = () => {
		clearTimeout(timer);
		timer = undefined;
		if (frame) return;
		last = performance.now() - 16;
		frame = requestAnimationFrame(step);
	};
	const step = (now: number) => {
		if (mark.gentle && now - last < SLOW_FRAME) {
			frame = requestAnimationFrame(step);
			return;
		}
		const moved = mark.tick(Math.min(0.05, Math.max(0, now - last) / 1000));
		last = now;
		if (moved) {
			frame = requestAnimationFrame(step);
			return;
		}
		frame = 0;
		const wait = mark.quiet();
		if (!Number.isFinite(wait)) return;
		const since = performance.now();
		timer = setTimeout(
			() => {
				mark.pass((performance.now() - since) / 1000);
				wake();
			},
			wait * 1000 + 30
		);
	};
	mark.onstir = wake;
	wake();
	return () => {
		cancelAnimationFrame(frame);
		clearTimeout(timer);
		frame = 0;
		mark.onstir = null;
	};
}
