/*
 * The mark's three outlines, worked out from where its eleven accounts are:
 * the sums behind src/lib/ui/mark.ts, which moves the accounts and draws what
 * these give back.
 *
 * They are apart from the rest of the mark so that they can be run off the
 * page's own thread as well as on it. Working the outlines out is most of what
 * a moving mark costs, and a page has other things to do while its mark
 * arrives or waits. src/lib/ui/outlines.worker.ts runs them there, and
 * src/lib/ui/elsewhere.ts is how a mark asks it.
 *
 * Pure, so it can be tested: the same accounts give the same paths, to the
 * letter, wherever it is run.
 */

const R = 13.5; // how far an account's ground reaches
const INSET = 2; // how far an outline stays inside its ground
const ROUND = 3; // how round the corner is where a border meets the shore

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
	seen: new Uint8Array(0),
	near: new Int32Array(0),
	loop: new Int32Array(0)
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
	buf.near = new Int32Array(size);
	buf.loop = new Int32Array(size * 2);
}
/*
 * The accounts that have ground, for the length of one drawing: where each
 * is, its reach squared, its share of each community, and how far down the
 * row being worked on is from it, squared. Kept as whole numbers of the
 * machine's own width, so nothing here is rounded that was not before.
 */
const here = {
	x: new Float64Array(0),
	y: new Float64Array(0),
	reach: new Float64Array(0),
	share: new Float64Array(0),
	down: new Float64Array(0)
};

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
	const N = X.length;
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

	// The accounts that have ground. As a rule each is wholly in one community,
	// and then they are taken a community at a time, so a point adds up only the
	// accounts that count towards each. The sums come out the same to the last
	// bit either way: the shares left out were noughts.
	if (here.x.length < N) {
		here.x = new Float64Array(N);
		here.y = new Float64Array(N);
		here.reach = new Float64Array(N);
		here.share = new Float64Array(N * 3);
		here.down = new Float64Array(N);
	}
	const { x: ax, y: ay, reach: ar, share: aw, down: ad } = here;
	let whole = true;
	for (let p = 0; p < N && whole; p++) {
		if (R * reach[p] < 0.5) continue;
		const w0 = W[p * 3];
		const w1 = W[p * 3 + 1];
		const w2 = W[p * 3 + 2];
		whole =
			(w0 === 0 || w0 === 1) &&
			(w1 === 0 || w1 === 1) &&
			(w2 === 0 || w2 === 1) &&
			w0 + w1 + w2 === 1;
	}
	let n = 0;
	const ends = [0, 0, 0];
	for (let k = 0; k < (whole ? 3 : 1); k++) {
		for (let p = 0; p < N; p++) {
			const rr = R * reach[p];
			if (rr < 0.5 || (whole && W[p * 3 + k] !== 1)) continue;
			ax[n] = X[p];
			ay[n] = Y[p];
			ar[n] = rr * rr;
			aw[n * 3] = W[p * 3];
			aw[n * 3 + 1] = W[p * 3 + 1];
			aw[n * 3 + 2] = W[p * 3 + 2];
			n++;
		}
		ends[k] = n;
	}
	const [n0, n1] = ends;
	const [border0, border1, border2] = border;
	const sea = -3 * step - 1;

	// First, at every point of the grid: how far inside the land it is, and how
	// far inside each community's side of the borders.
	for (let j = 0; j < ny; j++) {
		const y = y0 + j * step;
		for (let a = 0; a < n; a++) {
			const dy = y - ay[a];
			ad[a] = dy * dy;
		}
		for (let i = 0; i < nx; i++) {
			const x = x0 + i * step;
			let s0 = 0;
			let s1 = 0;
			let s2 = 0;
			if (whole) {
				let a = 0;
				for (; a < n0; a++) {
					const dx = x - ax[a];
					const q = ar[a] / (dx * dx + ad[a] + 0.01);
					s0 += q * q;
				}
				for (; a < n1; a++) {
					const dx = x - ax[a];
					const q = ar[a] / (dx * dx + ad[a] + 0.01);
					s1 += q * q;
				}
				for (; a < n; a++) {
					const dx = x - ax[a];
					const q = ar[a] / (dx * dx + ad[a] + 0.01);
					s2 += q * q;
				}
			} else {
				for (let a = 0; a < n; a++) {
					const dx = x - ax[a];
					const q = ar[a] / (dx * dx + ad[a] + 0.01);
					const f = q * q;
					s0 += aw[a * 3] * f;
					s1 += aw[a * 3 + 1] * f;
					s2 += aw[a * 3 + 2] * f;
				}
			}
			const at = j * nx + i;
			const all = s0 + s1 + s2;
			// A soft distance to the nearest account: 0 at the shore, more inland.
			land[at] = all > 1e-6 ? R * (1 - 1 / root4(all)) : -30 * R;
			if (land[at] < sea) {
				// Out at sea nothing is drawn, so the borders are not worked out.
				border0[at] = border1[at] = border2[at] = -R;
				continue;
			}
			// For each community, the stronger of the other two, taken softly so a
			// three-way corner stays round.
			const p0 = s0 * s0 * s0 * s0;
			const p1 = s1 * s1 * s1 * s1;
			const p2 = s2 * s2 * s2 * s2;
			const m0 = s0 > 1e-8 ? 1 / root4(s0) : 99;
			const m1 = s1 > 1e-8 ? 1 / root4(s1) : 99;
			const m2 = s2 > 1e-8 ? 1 / root4(s2) : 99;
			let rest = root4(p1 + p2);
			let theirs = rest > 1e-8 ? 1 / root4(rest) : 99;
			border0[at] = Math.max(-R, Math.min(R, (R * (theirs - m0)) / 2));
			rest = root4(p0 + p2);
			theirs = rest > 1e-8 ? 1 / root4(rest) : 99;
			border1[at] = Math.max(-R, Math.min(R, (R * (theirs - m1)) / 2));
			rest = root4(p0 + p1);
			theirs = rest > 1e-8 ? 1 / root4(rest) : 99;
			border2[at] = Math.max(-R, Math.min(R, (R * (theirs - m2)) / 2));
		}
	}

	// Those are not true distances yet. Dividing by how fast a value changes
	// makes it one, near enough, close to where it crosses zero.
	const twice = 2 * step;
	const slope = (v: Float32Array, at: number) => {
		const across = v[at + 1] - v[at - 1];
		const down = v[at + nx] - v[at - nx];
		// Not Math.hypot, which is slower and draws the same: this is worked out at every point.
		return Math.max(Math.sqrt(across * across + down * down) / twice, 0.25);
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

	// The points near enough the land for an outline to pass: found once, for
	// all three communities.
	const { near } = buf;
	const out = -2 * step;
	let count = 0;
	for (let j = 1; j < ny - 1; j++) {
		for (let i = 1; i < nx - 1; i++) {
			const at = j * nx + i;
			if (!(Math.min(shore[at], R) < out)) near[count++] = at;
		}
	}

	// An outline is where a community is `inset` inside both the shore and its borders.
	const paths: string[] = [];
	for (let k = 0; k < 3; k++) {
		const side = border[k];
		field.fill(-R, 0, size);
		for (let m = 0; m < count; m++) {
			const at = near[m];
			const edge = Math.min(shore[at], R);
			const mine = side[at] / slope(side, at);
			// A smooth minimum of the two, which rounds the corner where they meet.
			const h = Math.max(ROUND - Math.abs(edge - mine), 0);
			field[at] = Math.min(edge, mine) - (h * h) / (4 * ROUND) - inset;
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
		// A square's right-hand corners are the next square's left-hand ones.
		let left = (v[j * nx] >= 0 ? 1 : 0) | (v[j * nx + nx] >= 0 ? 8 : 0);
		for (let i = 0; i < nx - 1; i++) {
			const at = j * nx + i;
			const right = (v[at + 1] >= 0 ? 2 : 0) | (v[at + nx + 1] >= 0 ? 4 : 0);
			const code = left | right;
			left = ((right & 2) >> 1) | ((right & 4) << 1);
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
	const { loop } = buf;
	let d = '';
	for (const start of ids) {
		if (seen[start] === 2) continue;
		let len = 0;
		let at = start;
		let from = -1;
		while (at >= 0 && seen[at] !== 2) {
			seen[at] = 2;
			loop[len++] = at;
			const to = na[at] !== from ? na[at] : nb[at];
			from = at;
			at = to;
		}
		if (len < 5) continue;
		// Through the middle of each side, bending at each point: smooth, and it never overshoots.
		const last = loop[len - 1];
		d +=
			'M' + twoPlaces((px[last] + px[loop[0]]) / 2) + ' ' + twoPlaces((py[last] + py[loop[0]]) / 2);
		for (let k = 0; k < len; k++) {
			const p = loop[k];
			const q = loop[k + 1 < len ? k + 1 : 0];
			d +=
				'Q' +
				twoPlaces(px[p]) +
				' ' +
				twoPlaces(py[p]) +
				' ' +
				twoPlaces((px[p] + px[q]) / 2) +
				' ' +
				twoPlaces((py[p] + py[q]) / 2);
		}
		d += 'Z';
	}
	return d;
}

/*
 * A number to two places, as it is written in a path. Turning a number into
 * its digits is slow next to the rest of this, and an outline is a thousand or
 * two of them, drawn again every frame and mostly the same ones as last time.
 * So each is kept by its hundredths once it has been written: what comes back
 * is the very text the number would have made.
 */
const WRITTEN: (string | undefined)[] = [];
/** Hundredths from -200 to 300 in the drawing's units are kept: an arriving account starts well outside the mark. */
const LOWEST = -20000;
const KEPT = 50000;
function twoPlaces(value: number): string {
	const hundredths = Math.round(value * 100);
	const at = hundredths - LOWEST;
	if (!(at >= 0 && at < KEPT)) return String(hundredths / 100);
	return (WRITTEN[at] ??= String(hundredths / 100));
}
