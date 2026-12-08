// Ordinary differential equations: parsing of `y' = ...` / `y'' = ...` lines
// and a fixed-step RK4 solver. Kept free of Obsidian and mathjs so it can be
// unit-tested directly.

export type OdeOrder = 1 | 2;

/** One initial condition as written: `y(a) = b` (deriv 0) or `y'(a) = c` (deriv 1). */
export interface RawCondition {
	deriv: 0 | 1;
	at: string;
	value: string;
}

export interface OdeSpec {
	order: OdeOrder;
	/** Right-hand side, rewritten so that it can be compiled by mathjs (`y'` → `yp`). */
	rhs: string;
	conditions: RawCondition[];
}

/** Right-hand side f(x, y, y'); returns NaN where undefined. */
export type OdeRhs = (x: number, y: number, yp: number) => number;

/** Sampled solution, sorted by increasing x. */
export interface OdeCurve {
	xs: number[];
	ys: number[];
}

const PRIME = "(?:'|′)"; // ' or ′
const FIRST_HEAD = new RegExp(`^(?:y\\s*${PRIME}|dy\\s*/\\s*dx)\\s*=\\s*`, "i");
const SECOND_HEAD = new RegExp(
	`^(?:y\\s*(?:${PRIME}\\s*${PRIME}|″)|d\\s*\\^?\\s*2\\s*y\\s*/\\s*dx\\s*\\^?\\s*2)\\s*=\\s*`,
	"i"
);
const CONDITION = new RegExp(`^y\\s*(${PRIME})?\\s*\\(\\s*(.+?)\\s*\\)\\s*=\\s*(.+)$`);

/** True if the line body starts like a differential equation (`y' =`, `y'' =`, `dy/dx =`). */
export function isOdeLine(body: string): boolean {
	const s = body.trim();
	return FIRST_HEAD.test(s) || SECOND_HEAD.test(s);
}

/** Splits on commas that are not inside parentheses or brackets. */
export function splitTopLevel(str: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let cur = "";
	for (const ch of str) {
		if (ch === "(" || ch === "[") depth++;
		else if (ch === ")" || ch === "]") depth--;
		if (ch === "," && depth === 0) {
			out.push(cur.trim());
			cur = "";
		} else {
			cur += ch;
		}
	}
	if (cur.trim()) out.push(cur.trim());
	return out;
}

/**
 * Rewrites an ODE right-hand side for mathjs: `y'` and `dy/dx` become `yp`, and
 * `y(…)`, `x(…)`, `yp(…)` become products, since in an ODE they cannot be calls.
 */
export function rewriteRhs(rhs: string): string {
	let s = rhs.replace(/\bdy\s*\/\s*dx\b/gi, "yp");
	s = s.replace(new RegExp(`\\by\\s*${PRIME}`, "g"), "yp");
	s = s.replace(/\b(x|y|yp)\s*\(/g, "$1*(");
	return s;
}

/** Parses `y' = f, y(a) = b, ...`. Returns null if the line is not an ODE; throws on malformed ones. */
export function parseOdeSpec(body: string): OdeSpec | null {
	const s = body.trim();
	let order: OdeOrder;
	let rest: string;
	const second = s.match(SECOND_HEAD);
	const first = second ? null : s.match(FIRST_HEAD);
	if (second) {
		order = 2;
		rest = s.slice(second[0].length);
	} else if (first) {
		order = 1;
		rest = s.slice(first[0].length);
	} else {
		return null;
	}

	const parts = splitTopLevel(rest);
	if (parts.length === 0 || !parts[0]) throw new Error("missing right-hand side after '='");
	const [rhsRaw, ...condParts] = parts;

	const conditions: RawCondition[] = condParts.map((part) => {
		const m = part.match(CONDITION);
		if (!m) throw new Error(`"${part}" is not an initial condition; write y(a) = b or y'(a) = c`);
		return { deriv: m[1] ? 1 : 0, at: m[2], value: m[3].trim() };
	});

	return { order, rhs: rewriteRhs(rhsRaw), conditions };
}

/** Starting state of one solution curve. */
export interface InitialState {
	x0: number;
	y0: number;
	yp0: number;
}

/**
 * Groups evaluated conditions into starting states.
 * First order: every `y(a) = b` is its own curve.
 * Second order: the n-th `y(a) = b` pairs with the n-th `y'(a) = c`, at the same a.
 */
export function groupConditions(
	order: OdeOrder,
	conds: Array<{ deriv: 0 | 1; at: number; value: number }>
): InitialState[] {
	const ys = conds.filter((c) => c.deriv === 0);
	const yps = conds.filter((c) => c.deriv === 1);
	if (order === 1) {
		if (yps.length > 0) throw new Error("a first-order equation only takes conditions y(a) = b");
		return ys.map((c) => ({ x0: c.at, y0: c.value, yp0: NaN }));
	}
	if (ys.length === 0 || ys.length !== yps.length) {
		throw new Error("a second-order equation needs both y(a) = b and y'(a) = c for each curve");
	}
	return ys.map((c, i) => {
		if (Math.abs(c.at - yps[i].at) > 1e-12) {
			throw new Error(`y(${c.at}) and y'(${yps[i].at}) must be given at the same point`);
		}
		return { x0: c.at, y0: c.value, yp0: yps[i].value };
	});
}

export interface SolveOptions {
	xMin: number;
	xMax: number;
	/** Integration steps across [xMin, xMax]. */
	steps: number;
	/** Stop once y leaves [yLo, yHi] (blow-up or far off screen); the exit point is kept. */
	yLo: number;
	yHi: number;
	/** Safety cap on steps per direction, for starting points far outside the window. */
	maxSteps?: number;
}

/**
 * Solves y' = f(x, y) or y'' = f(x, y, y') with classical RK4, forwards and backwards from
 * the initial point, and returns the samples that fall inside [xMin, xMax] (plus one on each side).
 */
export function solveOde(order: OdeOrder, f: OdeRhs, init: InitialState, opts: SolveOptions): OdeCurve {
	const h = (opts.xMax - opts.xMin) / opts.steps;
	const maxSteps = opts.maxSteps ?? 50 * opts.steps;
	const forward = integrate(order, f, init, h, opts, maxSteps);
	const backward = integrate(order, f, init, -h, opts, maxSteps);
	// backward starts at x0 as well; drop the duplicate and reverse.
	const xs = backward.xs.slice(1).reverse().concat(forward.xs);
	const ys = backward.ys.slice(1).reverse().concat(forward.ys);
	return { xs, ys };
}

function integrate(
	order: OdeOrder,
	f: OdeRhs,
	init: InitialState,
	h: number,
	opts: SolveOptions,
	maxSteps: number
): OdeCurve {
	const xs: number[] = [];
	const ys: number[] = [];
	let x = init.x0;
	let y = init.y0;
	let v = init.yp0; // y' for second order
	const inWindow = (xx: number) => xx >= opts.xMin - Math.abs(h) && xx <= opts.xMax + Math.abs(h);
	const pastEnd = (xx: number) => (h > 0 ? xx > opts.xMax + Math.abs(h) : xx < opts.xMin - Math.abs(h));
	if (!Number.isFinite(y) || (order === 2 && !Number.isFinite(v))) return { xs, ys };

	if (inWindow(x)) {
		xs.push(x);
		ys.push(y);
	}

	for (let i = 0; i < maxSteps && !pastEnd(x); i++) {
		let ny: number;
		let nv = v;
		if (order === 1) {
			const k1 = f(x, y, NaN);
			const k2 = f(x + h / 2, y + (h / 2) * k1, NaN);
			const k3 = f(x + h / 2, y + (h / 2) * k2, NaN);
			const k4 = f(x + h, y + h * k3, NaN);
			ny = y + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
		} else {
			// System: y' = v, v' = f(x, y, v)
			const a1 = v;
			const b1 = f(x, y, v);
			const a2 = v + (h / 2) * b1;
			const b2 = f(x + h / 2, y + (h / 2) * a1, a2);
			const a3 = v + (h / 2) * b2;
			const b3 = f(x + h / 2, y + (h / 2) * a2, a3);
			const a4 = v + h * b3;
			const b4 = f(x + h, y + h * a3, a4);
			ny = y + (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
			nv = v + (h / 6) * (b1 + 2 * b2 + 2 * b3 + b4);
		}
		x = init.x0 + (i + 1) * h; // avoid drift from repeated addition
		if (!Number.isFinite(ny) || (order === 2 && !Number.isFinite(nv))) break;
		y = ny;
		v = nv;
		if (inWindow(x)) {
			xs.push(x);
			ys.push(y);
		}
		if (y < opts.yLo || y > opts.yHi) break;
	}
	return { xs, ys };
}

/** Linear interpolation of a solution at x; null outside the computed range. */
export function interpolateCurve(curve: OdeCurve, x: number): number | null {
	const { xs, ys } = curve;
	const n = xs.length;
	if (n === 0 || x < xs[0] || x > xs[n - 1]) return null;
	let lo = 0;
	let hi = n - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (xs[mid] <= x) lo = mid;
		else hi = mid;
	}
	if (hi === lo) return ys[lo];
	const t = (x - xs[lo]) / (xs[hi] - xs[lo]);
	return ys[lo] + t * (ys[hi] - ys[lo]);
}
