// Derivatives, Taylor polynomials and Riemann sums.
//
// Derivatives use truncated power-series arithmetic ("Taylor-mode automatic
// differentiation"): the parsed expression is evaluated with every value replaced
// by its Taylor coefficients around the expansion point. This is exact up to
// rounding at any order, unlike repeated symbolic differentiation, whose
// expressions grow exponentially, or finite differences, which lose accuracy.
//
// The module works on mathjs expression trees but does not import mathjs, so it
// stays testable with plain Node.

/** Truncated power series: s[k] is the coefficient of h^k. */
export type Series = Float64Array;

/** Minimal shape of the mathjs nodes this module walks. */
export interface ExprNode {
	type: string;
	value?: unknown;
	name?: string;
	fn?: unknown;
	op?: string;
	args?: ExprNode[];
	content?: ExprNode;
}

/** A user function from the block, e.g. `f(x) = x^2 sin(x)`. */
export interface UserFunction {
	param: string;
	body: ExprNode;
}

export interface SeriesContext {
	/** Numeric parameters (sliders, `a = 2`). Non-numbers are ignored. */
	scope: Record<string, unknown>;
	/** User functions by name. */
	defs: Map<string, UserFunction>;
}

/** Thrown when an expression uses something the series evaluator cannot expand. */
export class UnsupportedError extends Error {}

const CONSTANTS: Record<string, number> = {
	pi: Math.PI,
	PI: Math.PI,
	e: Math.E,
	E: Math.E,
	tau: 2 * Math.PI,
	phi: (1 + Math.sqrt(5)) / 2,
};

function constant(c: number, n: number): Series {
	const s = new Float64Array(n + 1);
	s[0] = c;
	return s;
}

function isConstant(s: Series): boolean {
	for (let k = 1; k < s.length; k++) if (s[k] !== 0) return false;
	return true;
}

function add(a: Series, b: Series, sign = 1): Series {
	const out = new Float64Array(a.length);
	for (let k = 0; k < a.length; k++) out[k] = a[k] + sign * b[k];
	return out;
}

function scale(a: Series, c: number): Series {
	return a.map((v) => v * c);
}

export function mul(a: Series, b: Series): Series {
	const n = a.length;
	const out = new Float64Array(n);
	for (let k = 0; k < n; k++) {
		let s = 0;
		for (let j = 0; j <= k; j++) s += a[j] * b[k - j];
		out[k] = s;
	}
	return out;
}

export function div(a: Series, b: Series): Series {
	if (b[0] === 0) throw new RangeError("division by zero");
	const n = a.length;
	const out = new Float64Array(n);
	for (let k = 0; k < n; k++) {
		let s = a[k];
		for (let j = 1; j <= k; j++) s -= b[j] * out[k - j];
		out[k] = s / b[0];
	}
	return out;
}

export function exp(a: Series): Series {
	const n = a.length;
	const out = new Float64Array(n);
	out[0] = Math.exp(a[0]);
	for (let k = 1; k < n; k++) {
		let s = 0;
		for (let j = 1; j <= k; j++) s += j * a[j] * out[k - j];
		out[k] = s / k;
	}
	return out;
}

/**
 * f = F(a) for a function whose derivative G = F' is known as a series in a:
 * f_k = (1/k) Σ_{j=1..k} j a_j G_{k-j}.
 */
function compose(f0: number, a: Series, g: Series): Series {
	const n = a.length;
	const out = new Float64Array(n);
	out[0] = f0;
	for (let k = 1; k < n; k++) {
		let s = 0;
		for (let j = 1; j <= k; j++) s += j * a[j] * g[k - j];
		out[k] = s / k;
	}
	return out;
}

export function log(a: Series): Series {
	if (!(a[0] > 0)) throw new RangeError("log of a non-positive value");
	return compose(Math.log(a[0]), a, div(constant(1, a.length - 1), a));
}

function sinCos(a: Series, hyperbolic: boolean): [Series, Series] {
	const n = a.length;
	const s = new Float64Array(n);
	const c = new Float64Array(n);
	s[0] = hyperbolic ? Math.sinh(a[0]) : Math.sin(a[0]);
	c[0] = hyperbolic ? Math.cosh(a[0]) : Math.cos(a[0]);
	const sign = hyperbolic ? 1 : -1;
	for (let k = 1; k < n; k++) {
		let ss = 0;
		let cc = 0;
		for (let j = 1; j <= k; j++) {
			ss += j * a[j] * c[k - j];
			cc += j * a[j] * s[k - j];
		}
		s[k] = ss / k;
		c[k] = (sign * cc) / k;
	}
	return [s, c];
}

/** a^p for a constant exponent p. */
export function powConst(a: Series, p: number): Series {
	const n = a.length;
	if (Number.isInteger(p) && p >= 0 && p <= 64) {
		let result = constant(1, n - 1);
		let base = a;
		let e = p;
		while (e > 0) {
			if (e & 1) result = mul(result, base);
			base = mul(base, base);
			e >>= 1;
		}
		return result;
	}
	if (Number.isInteger(p) && p < 0) return div(constant(1, n - 1), powConst(a, -p));
	if (!(a[0] > 0)) {
		if (a[0] === 0) throw new RangeError("non-integer power of 0 has no Taylor series");
		throw new RangeError("non-integer power of a negative value");
	}
	// y = a^p:  y_k = (1 / (k a_0)) Σ_{j=1..k} ((p + 1) j - k) a_j y_{k-j}
	const out = new Float64Array(n);
	out[0] = Math.pow(a[0], p);
	for (let k = 1; k < n; k++) {
		let s = 0;
		for (let j = 1; j <= k; j++) s += ((p + 1) * j - k) * a[j] * out[k - j];
		out[k] = s / (k * a[0]);
	}
	return out;
}

function sqrtSeries(a: Series): Series {
	return powConst(a, 0.5);
}

function cbrtSeries(a: Series): Series {
	if (a[0] < 0) return scale(powConst(scale(a, -1), 1 / 3), -1);
	return powConst(a, 1 / 3);
}

function oneMinusSquare(a: Series): Series {
	return add(constant(1, a.length - 1), mul(a, a), -1);
}

const UNARY: Record<string, (a: Series) => Series> = {
	exp,
	log,
	ln: log,
	log10: (a) => scale(log(a), 1 / Math.LN10),
	log2: (a) => scale(log(a), 1 / Math.LN2),
	sqrt: sqrtSeries,
	cbrt: cbrtSeries,
	sin: (a) => sinCos(a, false)[0],
	cos: (a) => sinCos(a, false)[1],
	tan: (a) => {
		const [s, c] = sinCos(a, false);
		return div(s, c);
	},
	cot: (a) => {
		const [s, c] = sinCos(a, false);
		return div(c, s);
	},
	sec: (a) => div(constant(1, a.length - 1), sinCos(a, false)[1]),
	csc: (a) => div(constant(1, a.length - 1), sinCos(a, false)[0]),
	sinh: (a) => sinCos(a, true)[0],
	cosh: (a) => sinCos(a, true)[1],
	tanh: (a) => {
		const [s, c] = sinCos(a, true);
		return div(s, c);
	},
	atan: (a) => compose(Math.atan(a[0]), a, div(constant(1, a.length - 1), add(constant(1, a.length - 1), mul(a, a)))),
	asin: (a) => compose(Math.asin(a[0]), a, powConst(oneMinusSquare(a), -0.5)),
	acos: (a) => compose(Math.acos(a[0]), a, scale(powConst(oneMinusSquare(a), -0.5), -1)),
	asinh: (a) =>
		compose(Math.asinh(a[0]), a, powConst(add(constant(1, a.length - 1), mul(a, a)), -0.5)),
	atanh: (a) => compose(Math.atanh(a[0]), a, div(constant(1, a.length - 1), oneMinusSquare(a))),
	abs: (a) => {
		if (a[0] === 0) throw new RangeError("abs is not differentiable at 0");
		return a[0] > 0 ? a : scale(a, -1);
	},
};

function nodeName(node: ExprNode): string {
	const fn = node.fn as ExprNode | string | undefined;
	if (typeof fn === "string") return fn;
	return fn?.name ?? node.name ?? "";
}

/**
 * Taylor coefficients of `node` around variable = a, up to degree n.
 * env maps variable names to their series (normally {x: a + h}).
 */
function evalSeries(
	node: ExprNode,
	env: Map<string, Series>,
	ctx: SeriesContext,
	n: number,
	depth = 0
): Series {
	if (depth > 64) throw new UnsupportedError("functions nest too deeply (recursive definition?)");
	switch (node.type) {
		case "ConstantNode": {
			const v = node.value;
			if (typeof v !== "number") throw new UnsupportedError(`constant ${String(v)}`);
			return constant(v, n);
		}
		case "ParenthesisNode":
			return evalSeries(node.content as ExprNode, env, ctx, n, depth);
		case "SymbolNode": {
			const name = node.name ?? "";
			const s = env.get(name);
			if (s) return s;
			const p = ctx.scope[name];
			if (typeof p === "number") return constant(p, n);
			if (name in CONSTANTS) return constant(CONSTANTS[name], n);
			throw new UnsupportedError(`unknown symbol ${name}`);
		}
		case "OperatorNode": {
			const args = (node.args ?? []).map((a) => evalSeries(a, env, ctx, n, depth));
			switch (nodeName(node)) {
				case "add":
					return args.reduce((acc, s) => add(acc, s));
				case "subtract":
					return add(args[0], args[1], -1);
				case "multiply":
					return args.reduce((acc, s) => mul(acc, s));
				case "divide":
					return div(args[0], args[1]);
				case "unaryMinus":
					return scale(args[0], -1);
				case "unaryPlus":
					return args[0];
				case "pow": {
					const [base, ex] = args;
					if (isConstant(ex)) return powConst(base, ex[0]);
					return exp(mul(ex, log(base)));
				}
				default:
					throw new UnsupportedError(`operator ${node.op ?? nodeName(node)}`);
			}
		}
		case "FunctionNode": {
			const name = nodeName(node);
			const rawArgs = node.args ?? [];
			const def = ctx.defs.get(name);
			if (def) {
				if (rawArgs.length !== 1) throw new UnsupportedError(`${name} takes one argument`);
				const arg = evalSeries(rawArgs[0], env, ctx, n, depth + 1);
				const inner = new Map(env);
				inner.set(def.param, arg);
				return evalSeries(def.body, inner, ctx, n, depth + 1);
			}
			const args = rawArgs.map((a) => evalSeries(a, env, ctx, n, depth));
			if (name === "log" && args.length === 2) return div(log(args[0]), log(args[1]));
			if (name === "pow" && args.length === 2) {
				return isConstant(args[1]) ? powConst(args[0], args[1][0]) : exp(mul(args[1], log(args[0])));
			}
			if (name === "nthRoot" && args.length === 2 && isConstant(args[1])) {
				return powConst(args[0], 1 / args[1][0]);
			}
			const f = UNARY[name];
			if (f && args.length === 1) return f(args[0]);
			throw new UnsupportedError(`function ${name}`);
		}
		default:
			throw new UnsupportedError(`${node.type}`);
	}
}

/**
 * Taylor coefficients c_0..c_n of the expression around variable = a,
 * so that f(a + h) ≈ Σ c_k h^k. Throws UnsupportedError for functions
 * without a series rule (gamma, zeta, ...) and RangeError at singular points.
 */
export function taylorCoefficients(
	node: ExprNode,
	variable: string,
	a: number,
	n: number,
	ctx: SeriesContext
): number[] {
	const xs = constant(a, n);
	if (n >= 1) xs[1] = 1;
	const env = new Map<string, Series>([[variable, xs]]);
	return Array.from(evalSeries(node, env, ctx, n));
}

/** k-th derivative at a: k! · c_k. */
export function derivativeAt(
	node: ExprNode,
	variable: string,
	a: number,
	k: number,
	ctx: SeriesContext
): number {
	const c = taylorCoefficients(node, variable, a, k, ctx);
	let fact = 1;
	for (let i = 2; i <= k; i++) fact *= i;
	return c[k] * fact;
}

/** Central-difference derivative (orders 1 and 2), used when series expansion is unsupported. */
export function numericDerivative(f: (x: number) => number, x: number, order: 1 | 2): number {
	const h = (order === 1 ? 1e-5 : 1e-4) * Math.max(1, Math.abs(x));
	if (order === 1) {
		// 5-point stencil, error O(h^4)
		return (-f(x + 2 * h) + 8 * f(x + h) - 8 * f(x - h) + f(x - 2 * h)) / (12 * h);
	}
	return (-f(x + 2 * h) + 16 * f(x + h) - 30 * f(x) + 16 * f(x - h) - f(x - 2 * h)) / (12 * h * h);
}

/**
 * Taylor coefficients from the Cauchy integral formula, for analytic functions that
 * the series evaluator cannot expand (gamma, zeta, ...): c_k = (1/N) Σ f(a + r ω^j) ω^{-jk} / r^k.
 * `f` takes a complex point (re, im) and returns f there, or null.
 */
export function cauchyCoefficients(
	f: (re: number, im: number) => { re: number; im: number } | null,
	a: number,
	n: number,
	radius = 0.5,
	points = 128
): number[] {
	const N = Math.max(points, 2 * (n + 1));
	const vals: Array<{ re: number; im: number }> = [];
	for (let j = 0; j < N; j++) {
		const th = (2 * Math.PI * j) / N;
		const v = f(a + radius * Math.cos(th), radius * Math.sin(th));
		if (!v || !Number.isFinite(v.re) || !Number.isFinite(v.im)) {
			throw new RangeError("function is not analytic near the expansion point");
		}
		vals.push(v);
	}
	const out: number[] = [];
	for (let k = 0; k <= n; k++) {
		let re = 0;
		for (let j = 0; j < N; j++) {
			const th = (-2 * Math.PI * j * k) / N;
			re += vals[j].re * Math.cos(th) - vals[j].im * Math.sin(th);
		}
		out.push(re / N / Math.pow(radius, k));
	}
	return out;
}

/** Evaluates Σ c_k (x - a)^k with Horner's rule. */
export function evalPolynomial(c: number[], a: number, x: number): number {
	const h = x - a;
	let s = 0;
	for (let k = c.length - 1; k >= 0; k--) s = s * h + c[k];
	return s;
}

export type RiemannRule = "left" | "right" | "mid" | "trapezoid" | "lower" | "upper";

export const RIEMANN_RULES: ReadonlySet<string> = new Set([
	"left",
	"right",
	"mid",
	"trapezoid",
	"lower",
	"upper",
]);

export interface RiemannPiece {
	x0: number;
	x1: number;
	/** Heights at the left and right edge (equal except for the trapezoid rule). */
	h0: number;
	h1: number;
}

/**
 * Riemann sum of f over [a, b] with n equal pieces. `lower`/`upper` take the minimum/maximum
 * of f sampled at 41 points per piece (a numerical inf/sup). Pieces where f is undefined are skipped
 * and make the sum NaN.
 */
export function riemannSum(
	f: (x: number) => number,
	a: number,
	b: number,
	n: number,
	rule: RiemannRule
): { sum: number; pieces: RiemannPiece[] } {
	const w = (b - a) / n;
	const pieces: RiemannPiece[] = [];
	let sum = 0;
	for (let i = 0; i < n; i++) {
		const x0 = a + i * w;
		const x1 = x0 + w;
		let h0: number;
		let h1: number;
		switch (rule) {
			case "left":
				h0 = h1 = f(x0);
				break;
			case "right":
				h0 = h1 = f(x1);
				break;
			case "trapezoid":
				h0 = f(x0);
				h1 = f(x1);
				break;
			case "lower":
			case "upper": {
				let best = rule === "lower" ? Infinity : -Infinity;
				for (let j = 0; j <= 40; j++) {
					const v = f(x0 + (w * j) / 40);
					if (!Number.isFinite(v)) {
						best = NaN;
						break;
					}
					best = rule === "lower" ? Math.min(best, v) : Math.max(best, v);
				}
				h0 = h1 = best;
				break;
			}
			case "mid":
			default:
				h0 = h1 = f((x0 + x1) / 2);
				break;
		}
		if (!Number.isFinite(h0) || !Number.isFinite(h1)) {
			sum = NaN;
			continue;
		}
		pieces.push({ x0, x1, h0, h1 });
		sum += (w * (h0 + h1)) / 2;
	}
	return { sum, pieces };
}
