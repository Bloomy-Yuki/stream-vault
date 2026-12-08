// Implicit curves F(x, y) = c and contour lines, by marching squares on a grid.
// Pure functions so they can be unit-tested without a DOM.

/** Values of F on a grid of (nx + 1) × (ny + 1) nodes; node (i, j) is at index j * (nx + 1) + i. */
export interface Grid {
	nx: number;
	ny: number;
	values: Float64Array;
}

/** Polyline in grid coordinates (i, j may be fractional). */
export type Polyline = Array<[number, number]>;

/**
 * Samples F on a grid covering [x0, x1] × [y0, y1]; j = 0 is the bottom row (y0).
 * Undefined values become NaN.
 */
export function sampleGrid(
	f: (x: number, y: number) => number,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	nx: number,
	ny: number
): Grid {
	const values = new Float64Array((nx + 1) * (ny + 1));
	for (let j = 0; j <= ny; j++) {
		const y = y0 + ((y1 - y0) * j) / ny;
		for (let i = 0; i <= nx; i++) {
			const x = x0 + ((x1 - x0) * i) / nx;
			const v = f(x, y);
			values[j * (nx + 1) + i] = Number.isFinite(v) ? v : NaN;
		}
	}
	return { nx, ny, values };
}

/**
 * Traces the level set F = level and joins the pieces into polylines.
 *
 * `check(gi, gj)`, if given, evaluates F - level at a crossing point (grid coordinates). A crossing
 * where |F - level| there is larger than at both ends of the edge is a sign change through a pole
 * (as in 1/x = y near x = 0), not a real crossing, and is dropped.
 */
export function marchingSquares(
	grid: Grid,
	level: number,
	check?: (gi: number, gj: number) => number
): Polyline[] {
	const { nx, ny, values } = grid;
	const W = nx + 1;
	const v = (i: number, j: number) => values[j * W + i] - level;

	// Edge ids: horizontal edge (i, j)-(i+1, j) → j * nx + i; vertical edge (i, j)-(i, j+1) → H + j * W + i.
	const H = (ny + 1) * nx; // first id after all horizontal edges
	const points = new Map<number, [number, number]>();
	const rejected = new Set<number>();
	const adjacency = new Map<number, number[]>();

	const edgePoint = (id: number): [number, number] | null => {
		if (rejected.has(id)) return null;
		const cached = points.get(id);
		if (cached) return cached;
		let a: number;
		let b: number;
		let p: [number, number];
		if (id < H) {
			const j = Math.floor(id / nx);
			const i = id - j * nx;
			a = v(i, j);
			b = v(i + 1, j);
			p = [i + a / (a - b), j];
		} else {
			const k = id - H;
			const j = Math.floor(k / W);
			const i = k - j * W;
			a = v(i, j);
			b = v(i, j + 1);
			p = [i, j + a / (a - b)];
		}
		if (check) {
			const mid = Math.abs(check(p[0], p[1]));
			if (!(mid <= Math.max(Math.abs(a), Math.abs(b)))) {
				rejected.add(id);
				return null;
			}
		}
		points.set(id, p);
		return p;
	};

	const link = (e1: number, e2: number) => {
		if (!edgePoint(e1) || !edgePoint(e2)) return;
		(adjacency.get(e1) ?? adjacency.set(e1, []).get(e1)!).push(e2);
		(adjacency.get(e2) ?? adjacency.set(e2, []).get(e2)!).push(e1);
	};

	for (let j = 0; j < ny; j++) {
		for (let i = 0; i < nx; i++) {
			const a = v(i, j); // bottom-left
			const b = v(i + 1, j); // bottom-right
			const c = v(i + 1, j + 1); // top-right
			const d = v(i, j + 1); // top-left
			if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c) || Number.isNaN(d)) continue;
			const idx = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
			if (idx === 0 || idx === 15) continue;
			const bottom = j * nx + i;
			const top = (j + 1) * nx + i;
			const left = H + j * W + i;
			const right = H + j * W + i + 1;
			switch (idx) {
				case 1:
				case 14:
					link(left, bottom);
					break;
				case 2:
				case 13:
					link(bottom, right);
					break;
				case 3:
				case 12:
					link(left, right);
					break;
				case 4:
				case 11:
					link(right, top);
					break;
				case 6:
				case 9:
					link(bottom, top);
					break;
				case 7:
				case 8:
					link(left, top);
					break;
				case 5:
				case 10: {
					// Saddle: decide by the value at the cell centre.
					const centre = (a + b + c + d) / 4;
					const centreHigh = centre > 0;
					if ((idx === 5) === centreHigh) {
						link(left, top);
						link(bottom, right);
					} else {
						link(left, bottom);
						link(right, top);
					}
					break;
				}
			}
		}
	}

	// Walk the graph into polylines: open chains first (start at degree-1 ends), then loops.
	const used = new Set<string>();
	const key = (p: number, q: number) => (p < q ? `${p},${q}` : `${q},${p}`);
	const lines: Polyline[] = [];
	const walk = (start: number) => {
		const line: Polyline = [points.get(start)!];
		let prev = -1;
		let cur = start;
		for (;;) {
			const next = (adjacency.get(cur) ?? []).find((e) => e !== prev && !used.has(key(cur, e)))
				?? (adjacency.get(cur) ?? []).find((e) => !used.has(key(cur, e)));
			if (next === undefined) break;
			used.add(key(cur, next));
			line.push(points.get(next)!);
			prev = cur;
			cur = next;
			if (cur === start) break;
		}
		if (line.length > 1) lines.push(line);
	};
	for (const [id, nbrs] of adjacency) {
		if (nbrs.length === 1 && !used.has(key(id, nbrs[0]))) walk(id);
	}
	for (const [id, nbrs] of adjacency) {
		if (nbrs.some((e) => !used.has(key(id, e)))) walk(id);
	}
	return lines;
}

/** About `count` evenly spaced "nice" levels covering the bulk (2nd–98th percentile) of the values. */
export function niceLevels(values: ArrayLike<number>, count = 10): number[] {
	const finite = Array.from(values).filter((v) => Number.isFinite(v)).sort((p, q) => p - q);
	if (finite.length === 0) return [];
	const lo = finite[Math.floor(finite.length * 0.02)];
	const hi = finite[Math.min(finite.length - 1, Math.ceil(finite.length * 0.98))];
	if (!(hi > lo)) return [lo];
	const raw = (hi - lo) / count;
	const mag = Math.pow(10, Math.floor(Math.log10(raw)));
	const norm = raw / mag;
	const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
	const out: number[] = [];
	for (let l = Math.ceil(lo / step) * step; l <= hi + 1e-12 * step; l += step) {
		out.push(Math.abs(l) < 1e-12 * step ? 0 : Number(l.toPrecision(12)));
	}
	return out;
}

/** Robust value range (2nd–98th percentile) for color scales. */
export function robustRange(values: ArrayLike<number>): [number, number] | null {
	const finite = Array.from(values).filter((v) => Number.isFinite(v)).sort((p, q) => p - q);
	if (finite.length === 0) return null;
	const lo = finite[Math.floor(finite.length * 0.02)];
	const hi = finite[Math.min(finite.length - 1, Math.ceil(finite.length * 0.98))];
	return hi > lo ? [lo, hi] : [lo - 1, lo + 1];
}

// Viridis, sampled at 9 stops (matplotlib's colormap).
const VIRIDIS: Array<[number, number, number]> = [
	[68, 1, 84],
	[71, 44, 122],
	[59, 81, 139],
	[44, 113, 142],
	[33, 144, 141],
	[39, 173, 129],
	[92, 200, 99],
	[170, 220, 50],
	[253, 231, 37],
];

/** Viridis color for t in [0, 1] (clamped). */
export function viridis(t: number): [number, number, number] {
	const x = Math.max(0, Math.min(1, t)) * (VIRIDIS.length - 1);
	const i = Math.min(VIRIDIS.length - 2, Math.floor(x));
	const f = x - i;
	const a = VIRIDIS[i];
	const b = VIRIDIS[i + 1];
	return [
		Math.round(a[0] + f * (b[0] - a[0])),
		Math.round(a[1] + f * (b[1] - a[1])),
		Math.round(a[2] + f * (b[2] - a[2])),
	];
}
