// Numerical analysis on real functions of one variable: antiderivatives, roots,
// extrema, inflection points, discontinuities, and piecewise definitions.
//
// Everything here works on plain JS functions (x) => number, where NaN means
// "undefined at x", so it is testable without mathjs or the DOM.

export type RealFn = (x: number) => number;

// ---------------------------------------------------------------------------------------
// Antiderivative F(x) = ∫_a^x f(t) dt
// ---------------------------------------------------------------------------------------

/** 5-point Gauss–Legendre nodes and weights on [-1, 1] (exact for polynomials of degree ≤ 9). */
const GL_NODES = [0, -0.5384693101056831, 0.5384693101056831, -0.9061798459386640, 0.9061798459386640];
const GL_WEIGHTS = [0.5688888888888889, 0.4786286704993665, 0.4786286704993665, 0.2369268850561891, 0.2369268850561891];

/** ∫_lo^hi f with one 5-point Gauss–Legendre rule. Nodes avoid the endpoints. */
export function gaussLegendre(f: RealFn, lo: number, hi: number): number {
	const mid = (lo + hi) / 2;
	const half = (hi - lo) / 2;
	let s = 0;
	for (let i = 0; i < 5; i++) s += GL_WEIGHTS[i] * f(mid + half * GL_NODES[i]);
	return s * half;
}

/**
 * ∫_lo^hi f, halving cells until two levels of Gauss–Legendre agree. Integrable endpoint
 * singularities (1/√x) converge; a non-integrable one (1/x at 0) keeps contributing about the
 * same amount on every halving and returns NaN.
 */
export function adaptiveIntegral(f: RealFn, lo: number, hi: number, whole = gaussLegendre(f, lo, hi), depth = 0): number {
	const mid = (lo + hi) / 2;
	const l = gaussLegendre(f, lo, mid);
	const r = gaussLegendre(f, mid, hi);
	const sum = l + r;
	if (!Number.isFinite(sum)) return NaN;
	if (Math.abs(sum - whole) <= 1e-11 * Math.max(1, Math.abs(sum))) return sum;
	if (depth >= 45) return Math.abs(sum) < 1e-6 ? sum : NaN;
	return adaptiveIntegral(f, lo, mid, l, depth + 1) + adaptiveIntegral(f, mid, hi, r, depth + 1);
}

/**
 * F(x) = ∫_a^x f(t) dt, evaluated from a table of cumulative integrals over cells of
 * width h, extended lazily in both directions. Once a cell is undefined (NaN) the integral
 * stays undefined beyond it: the improper integral across a pole does not exist.
 */
export function makeAntiderivative(f: RealFn, a: number, h = 0.02, maxCells = 200_000): RealFn {
	const right: number[] = [0]; // right[k] = ∫_a^{a + k h}
	const left: number[] = [0]; // left[k] = ∫_a^{a - k h}
	const extend = (table: number[], dir: 1 | -1, k: number) => {
		while (table.length <= k) {
			const j = table.length - 1;
			const lo = a + dir * j * h;
			const hi = a + dir * (j + 1) * h;
			table.push(table[j] + dir * adaptiveIntegral(f, Math.min(lo, hi), Math.max(lo, hi)));
		}
	};
	return (x: number) => {
		if (!Number.isFinite(x)) return NaN;
		const u = (x - a) / h;
		const k = Math.floor(Math.abs(u));
		if (k > maxCells) return NaN;
		if (u >= 0) {
			extend(right, 1, k);
			const start = a + k * h;
			return x === start ? right[k] : right[k] + adaptiveIntegral(f, start, x);
		}
		extend(left, -1, k);
		const start = a - k * h;
		return x === start ? left[k] : left[k] - adaptiveIntegral(f, x, start);
	};
}

// ---------------------------------------------------------------------------------------
// Roots, extrema, inflection points
// ---------------------------------------------------------------------------------------

export interface MarkedPoint {
	x: number;
	y: number;
	/** "root", "max", "min", "inflection", "intersection". */
	kind: string;
}

function bisect(f: RealFn, a: number, b: number, fa: number): number {
	for (let i = 0; i < 80; i++) {
		const m = (a + b) / 2;
		if (m === a || m === b) break;
		const fm = f(m);
		// Undefined exactly here (f' of |x| at its kink): this is the sign change.
		if (!Number.isFinite(fm)) return m;
		if (fm === 0) return m;
		if (Math.sign(fm) === Math.sign(fa)) {
			a = m;
			fa = fm;
		} else {
			b = m;
		}
	}
	return (a + b) / 2;
}

/** Minimiser of |f| on [a, b] by golden-section search. */
function minAbs(f: RealFn, a: number, b: number): number {
	const g = (Math.sqrt(5) - 1) / 2;
	let c = b - g * (b - a);
	let d = a + g * (b - a);
	for (let i = 0; i < 90; i++) {
		if (Math.abs(f(c)) < Math.abs(f(d))) b = d;
		else a = c;
		c = b - g * (b - a);
		d = a + g * (b - a);
	}
	return (a + b) / 2;
}

/** Rounds values like 1.9999999999997 to 2 when that is just as good a root. */
function snap(x: number, f: RealFn, tol: number): number {
	for (const digits of [10, 12]) {
		const s = Number(x.toPrecision(digits));
		if (s !== x && Math.abs(f(s)) <= Math.max(Math.abs(f(x)), tol * 1e-3)) return s;
	}
	return x;
}

function median(values: number[]): number {
	if (values.length === 0) return 0;
	const s = [...values].sort((p, q) => p - q);
	return s[Math.floor(s.length / 2)];
}

export interface RootOptions {
	samples?: number;
	/** Also report zeros without a sign change (double roots like x² at 0). */
	touching?: boolean;
	/** Accept sign changes where |f| does not become small (kinks of f', not poles). */
	acceptJump?: (x: number) => boolean;
	/** Only zeros where f changes sign (a sample exactly on a zero of x² does not count). */
	signChange?: boolean;
}

/**
 * Zeros of f in [lo, hi]: sign changes refined by bisection, plus (optionally) touching
 * zeros found as small local minima of |f|. Sign changes across poles or jumps are rejected
 * unless `acceptJump` approves them.
 */
export function findRoots(f: RealFn, lo: number, hi: number, opts: RootOptions = {}): number[] {
	const n = opts.samples ?? 2000;
	const xs: number[] = [];
	const ys: number[] = [];
	for (let i = 0; i <= n; i++) {
		const x = lo + ((hi - lo) * i) / n;
		xs.push(x);
		ys.push(f(x));
	}
	const finite = ys.filter((v) => Number.isFinite(v)).map(Math.abs);
	const scale = Math.max(1, median(finite));
	const tol = 1e-7 * scale;
	const out: number[] = [];
	const push = (r: number) => {
		if (!Number.isFinite(r) || r < lo - 1e-12 || r > hi + 1e-12) return;
		const snapped = snap(r, f, tol);
		if (out.some((q) => Math.abs(q - snapped) <= 1e-7 * (hi - lo))) return;
		out.push(snapped);
	};
	for (let i = 0; i <= n; i++) {
		const y = ys[i];
		if (y === 0) {
			const l = ys[i - 1];
			const r = ys[i + 1];
			if (!opts.signChange || (Number.isFinite(l) && Number.isFinite(r) && l * r < 0)) push(xs[i]);
			continue;
		}
		if (i === 0) continue;
		const yp = ys[i - 1];
		if (!Number.isFinite(y) || !Number.isFinite(yp) || yp === 0) continue;
		if (Math.sign(y) !== Math.sign(yp)) {
			const r = bisect(f, xs[i - 1], xs[i], yp);
			const fr = f(r);
			if (Number.isFinite(fr) && Math.abs(fr) <= Math.max(tol, 1e-3 * Math.min(Math.abs(y), Math.abs(yp)))) {
				push(r);
			} else if (opts.acceptJump?.(r)) {
				push(r);
			}
		}
	}
	if (opts.touching) {
		for (let i = 1; i < n; i++) {
			const [a, b, c] = [ys[i - 1], ys[i], ys[i + 1]];
			if (![a, b, c].every(Number.isFinite)) continue;
			if (Math.sign(a) !== Math.sign(c) || a === 0 || c === 0) continue;
			if (!(Math.abs(b) <= Math.abs(a) && Math.abs(b) <= Math.abs(c))) continue;
			const r = minAbs(f, xs[i - 1], xs[i + 1]);
			const fr = f(r);
			if (Number.isFinite(fr) && Math.abs(fr) <= tol) push(r);
		}
	}
	return out.sort((p, q) => p - q);
}

/** True if f is finite at x and has no jump there (checked on a tiny scale). */
export function continuousAt(f: RealFn, x: number, span: number): boolean {
	const v = f(x);
	if (!Number.isFinite(v)) return false;
	const d = 1e-7 * span;
	const l = f(x - d);
	const r = f(x + d);
	const tol = 1e-4 * Math.max(1, Math.abs(v));
	return Number.isFinite(l) && Number.isFinite(r) && Math.abs(l - v) <= tol && Math.abs(r - v) <= tol;
}

/**
 * Local extrema of f in [lo, hi]: sign changes of f' where f is continuous (this includes
 * kinks like |x| at 0, where f' jumps). Flat points like x³ at 0 are not extrema.
 */
export function findExtrema(f: RealFn, df: RealFn, lo: number, hi: number): MarkedPoint[] {
	const span = hi - lo;
	const pts = findRoots(df, lo, hi, { acceptJump: (x) => continuousAt(f, x, span), signChange: true });
	const out: MarkedPoint[] = [];
	const d = 1e-4 * span;
	for (const x of pts) {
		const y = f(x);
		if (!Number.isFinite(y) || !continuousAt(f, x, span)) continue;
		const l = df(x - d);
		const r = df(x + d);
		let kind: string;
		if (l > 0 && r < 0) kind = "max";
		else if (l < 0 && r > 0) kind = "min";
		else {
			// Fall back to comparing values when f' is undefined next to x.
			const fl = f(x - d);
			const fr = f(x + d);
			if (fl < y && fr < y) kind = "max";
			else if (fl > y && fr > y) kind = "min";
			else continue;
		}
		const px = polishExtremum(f, x, kind, span);
		if (!isLocalExtremum(f, px, kind, span)) continue;
		out.push({ x: px, y: f(px), kind });
	}
	return out;
}

/**
 * Checks on f itself that x is a local min/max at several small scales. This rejects spurious
 * sign changes of a finite-difference f' next to a pole (Γ near −12), where f keeps decreasing
 * (or increasing) towards the pole.
 */
function isLocalExtremum(f: RealFn, x: number, kind: string, span: number): boolean {
	const y = f(x);
	if (!Number.isFinite(y)) return false;
	const tol = 1e-9 * Math.max(1e-6, Math.abs(y)) + 1e-15;
	for (const r of [1e-7, 1e-6, 1e-5, 1e-4, 1e-3]) {
		for (const v of [f(x - r * span), f(x + r * span)]) {
			if (!Number.isFinite(v)) return false;
			if (kind === "min" ? v < y - tol : v > y + tol) return false;
		}
	}
	return true;
}

/**
 * Moves an extremum found from f' (which may be inexact near kinks, where f' comes from
 * finite differences) to a nearby round number if f is at least as extreme there.
 */
function polishExtremum(f: RealFn, x: number, kind: string, span: number): number {
	const y = f(x);
	const better = (c: number) => {
		const v = f(c);
		return Number.isFinite(v) && (kind === "min" ? v <= y : v >= y);
	};
	const candidates = [0, ...[1, 2, 3, 4, 5, 6, 8, 10].map((d) => Number(x.toPrecision(d)))];
	for (const c of candidates) {
		if (c !== x && Math.abs(c - x) <= 1e-3 * span && better(c)) return c;
	}
	return x;
}

/** Inflection points: sign changes of f'' where f is continuous. */
export function findInflections(f: RealFn, d2f: RealFn, lo: number, hi: number): MarkedPoint[] {
	const span = hi - lo;
	return findRoots(d2f, lo, hi, { acceptJump: (x) => continuousAt(f, x, span), signChange: true })
		.filter((x) => continuousAt(f, x, span))
		.map((x) => ({ x, y: f(x), kind: "inflection" }));
}

// ---------------------------------------------------------------------------------------
// Discontinuities: jumps, holes, removable points, vertical asymptotes
// ---------------------------------------------------------------------------------------

export type DiscontinuityKind = "jump" | "hole" | "removable" | "asymptote";

export interface Discontinuity {
	x: number;
	kind: DiscontinuityKind;
	/** One-sided limits (finite ones only) and the value at x, if defined. */
	left?: number;
	right?: number;
	value?: number;
}

/** One-sided limit of f at c from direction dir, or ±Infinity, or NaN if it does not settle. */
function oneSided(f: RealFn, c: number, dir: 1 | -1, span: number, ySpan: number): number {
	const near = f(c + dir * 1e-9 * span);
	const mid = f(c + dir * 1e-7 * span);
	const far = f(c + dir * 1e-5 * span);
	if (!Number.isFinite(near) || !Number.isFinite(mid)) return NaN;
	// Growing without bound: a pole.
	if (Math.abs(near) > 50 * ySpan && Math.abs(near) > 3 * Math.abs(mid) && Math.abs(mid) >= Math.abs(far)) {
		return Math.sign(near) * Infinity;
	}
	// Settled: the two closest samples agree to within a small fraction of the window.
	if (Math.abs(near - mid) <= 1e-5 * ySpan && Math.abs(mid - far) <= 1e-2 * ySpan + 100 * Math.abs(near - mid)) {
		return near;
	}
	return NaN;
}

/** Classifies the behaviour of f at c, or returns null if f is continuous there. */
export function classifyPoint(f: RealFn, c: number, span: number, ySpan: number): Discontinuity | null {
	const L = oneSided(f, c, -1, span, ySpan);
	const R = oneSided(f, c, 1, span, ySpan);
	const v = f(c);
	const value = Number.isFinite(v) ? v : undefined;
	if (Math.abs(L) === Infinity || Math.abs(R) === Infinity) return { x: c, kind: "asymptote" };
	if (!Number.isFinite(L) || !Number.isFinite(R)) return null; // domain edge or oscillation
	const tol = 1e-6 * Math.max(ySpan, Math.abs(L), Math.abs(R));
	if (Math.abs(L - R) > tol) return { x: c, kind: "jump", left: L, right: R, value };
	if (value === undefined) return { x: c, kind: "hole", left: L, right: R };
	if (Math.abs(value - L) > tol) return { x: c, kind: "removable", left: L, right: R, value };
	return null;
}

/** Locates a jump inside [a, b] by repeatedly keeping the half with the larger change. */
function locateJump(f: RealFn, a: number, b: number): number {
	let fa = f(a);
	let fb = f(b);
	for (let i = 0; i < 70; i++) {
		const m = (a + b) / 2;
		if (m === a || m === b) break;
		const fm = f(m);
		const dl = Number.isFinite(fa) && Number.isFinite(fm) ? Math.abs(fm - fa) : Infinity;
		const dr = Number.isFinite(fb) && Number.isFinite(fm) ? Math.abs(fb - fm) : Infinity;
		if (dl >= dr) {
			b = m;
			fb = fm;
		} else {
			a = m;
			fa = fm;
		}
	}
	return (a + b) / 2;
}

/**
 * Discontinuities of f inside [lo, hi]. Candidates come from big jumps between samples, from
 * isolated undefined samples, and from `hints` (zeros of denominators, piecewise boundaries);
 * each candidate is then classified from its one-sided limits.
 */
export function findDiscontinuities(
	f: RealFn,
	lo: number,
	hi: number,
	ySpan: number,
	hints: number[] = [],
	samples = 1500,
	limit = 60
): Discontinuity[] {
	const span = hi - lo;
	const candidates: number[] = [];
	const ys: number[] = [];
	const xs: number[] = [];
	for (let i = 0; i <= samples; i++) {
		const x = lo + (span * i) / samples;
		xs.push(x);
		ys.push(f(x));
	}
	const diff = (i: number) =>
		i >= 1 && i <= samples && Number.isFinite(ys[i]) && Number.isFinite(ys[i - 1])
			? Math.abs(ys[i] - ys[i - 1])
			: 0;
	for (let i = 1; i <= samples; i++) {
		const a = ys[i - 1];
		const b = ys[i];
		const bothFinite = Number.isFinite(a) && Number.isFinite(b);
		// A jump stands out from the neighbouring differences; a steep but smooth function
		// (x³ far from the origin) changes by similar amounts on every step.
		const d = diff(i);
		// Compared with the smaller neighbour, so a jump split over two steps by a sample that
		// lands on it (sign(x) at exactly 0) still counts.
		const spike = d > 0.002 * ySpan && d > 2.5 * Math.min(diff(i - 1), diff(i + 1));
		// A sign change between two large values: a pole like tan's, where the neighbouring
		// differences are large too.
		const pole = Math.sign(a) !== Math.sign(b) && Math.min(Math.abs(a), Math.abs(b)) > 0.5 * ySpan;
		if (bothFinite && (spike || pole)) {
			if (candidates.length < 400) candidates.push(locateJump(f, xs[i - 1], xs[i]));
		}
		// Undefined sample between two defined ones: a hole hit exactly.
		if (i < samples && !Number.isFinite(b) && Number.isFinite(a) && Number.isFinite(ys[i + 1])) {
			candidates.push(xs[i]);
		}
	}
	candidates.push(...hints.filter((h) => h > lo && h < hi));

	const out: Discontinuity[] = [];
	for (const raw of candidates.sort((p, q) => p - q)) {
		// Too many to mark (floor(10x) over a wide window): mark none rather than some.
		if (out.length > limit) return [];
		// Prefer a nearby "round" location (the jump of floor at 2, not at 1.9999999999998).
		let c = Math.abs(raw) <= 1e-9 * span ? 0 : raw;
		for (const digits of [8, 10, 12]) {
			if (c === 0) break;
			const s = Number(raw.toPrecision(digits));
			if (Math.abs(s - raw) <= 1e-9 * span) {
				c = s;
				break;
			}
		}
		if (out.some((d) => Math.abs(d.x - c) <= 1e-6 * span)) continue;
		const d = classifyPoint(f, c, span, ySpan);
		if (d) out.push(d);
	}
	return out.length > limit ? [] : out;
}

// ---------------------------------------------------------------------------------------
// Piecewise definitions {cond: expr, cond: expr, expr}
// ---------------------------------------------------------------------------------------

function splitTop(s: string, sep: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let cur = "";
	for (const ch of s) {
		if ("([{".includes(ch)) depth++;
		else if (")]}".includes(ch)) depth--;
		if (ch === sep && depth === 0) {
			out.push(cur.trim());
			cur = "";
		} else cur += ch;
	}
	if (cur.trim()) out.push(cur.trim());
	return out;
}

export interface Piece {
	/** Condition, or null for the final "otherwise" branch. */
	cond: string | null;
	expr: string;
}

/**
 * Parses the inside of `{x < 0: -x, x <= 2: x^2, 4}` into pieces. The last piece may have no
 * condition (or `else:` / `otherwise:`). Returns null if `body` is not a piecewise definition.
 */
export function parsePiecewise(body: string): Piece[] | null {
	const s = body.trim();
	if (!s.startsWith("{") || !s.endsWith("}")) return null;
	const parts = splitTop(s.slice(1, -1), ",");
	if (parts.length === 0) return null;
	const pieces: Piece[] = [];
	parts.forEach((part, i) => {
		const colon = splitTop(part, ":");
		if (colon.length === 2) {
			const cond = /^(else|otherwise)$/i.test(colon[0]) ? null : colon[0];
			pieces.push({ cond, expr: colon[1] });
		} else if (colon.length === 1 && i === parts.length - 1) {
			pieces.push({ cond: null, expr: colon[0] });
		} else {
			throw new Error(`"${part}" is not a piece; write condition: expression`);
		}
	});
	if (pieces.slice(0, -1).some((p) => p.cond === null)) {
		throw new Error("only the last piece may have no condition");
	}
	return pieces;
}

/** Nested conditional expression for mathjs: c1 ? (e1) : (c2 ? (e2) : NaN). */
export function piecewiseToConditional(pieces: Piece[]): string {
	let out = "NaN";
	for (let i = pieces.length - 1; i >= 0; i--) {
		const p = pieces[i];
		const cond = p.cond?.replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/≠/g, "!=");
		out = cond === undefined || cond === null ? `(${p.expr})` : `((${cond}) ? (${p.expr}) : ${out})`;
	}
	return out;
}

/** Finds `{...}` groups at any depth in an expression; returns [start, end) index pairs. */
export function findBraceGroups(s: string): Array<[number, number]> {
	const out: Array<[number, number]> = [];
	let depth = 0;
	let start = -1;
	for (let i = 0; i < s.length; i++) {
		if (s[i] === "{") {
			if (depth === 0) start = i;
			depth++;
		} else if (s[i] === "}") {
			depth--;
			if (depth === 0 && start >= 0) out.push([start, i + 1]);
			if (depth < 0) throw new Error("unbalanced }");
		}
	}
	if (depth !== 0) throw new Error("unbalanced {");
	return out;
}

/** Short coordinate text: integers exactly, otherwise 4 significant digits. */
export function formatCoordinate(v: number): string {
	if (Math.abs(v) < 1e-12) return "0";
	const r = Math.round(v);
	const s = Math.abs(v - r) < 1e-9 * Math.max(1, Math.abs(v)) ? String(r) : String(Number(v.toPrecision(4)));
	return s.replace(/^-/, "−");
}
