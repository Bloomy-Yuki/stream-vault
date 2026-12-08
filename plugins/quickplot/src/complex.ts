// Pure helpers for complex (domain-coloring) plots.
// Kept free of Obsidian and mathjs imports so they can be unit tested with plain Node.

export type ComplexStyle = "bands" | "plain" | "phase";

export const COMPLEX_STYLES: ReadonlySet<string> = new Set(["bands", "plain", "phase"]);

export interface ComplexParts {
	re: number;
	im: number;
}

/**
 * Normalises a mathjs evaluation result (a plain number, a mathjs Complex,
 * or anything else) into real and imaginary parts.
 * Returns null when the value is not numeric (matrices, strings, undefined...).
 */
export function toComplexParts(value: unknown): ComplexParts | null {
	if (typeof value === "number") {
		return { re: value, im: 0 };
	}
	if (value !== null && typeof value === "object") {
		const v = value as { re?: unknown; im?: unknown };
		if (typeof v.re === "number" && typeof v.im === "number") {
			return { re: v.re, im: v.im };
		}
	}
	return null;
}

/** Converts HSV (all in [0, 1]) to 8-bit RGB. */
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
	const hh = (((h % 1) + 1) % 1) * 6;
	const i = Math.floor(hh);
	const f = hh - i;
	const p = v * (1 - s);
	const q = v * (1 - s * f);
	const t = v * (1 - s * (1 - f));
	let r: number;
	let g: number;
	let b: number;
	switch (i) {
		case 0:
			[r, g, b] = [v, t, p];
			break;
		case 1:
			[r, g, b] = [q, v, p];
			break;
		case 2:
			[r, g, b] = [p, v, t];
			break;
		case 3:
			[r, g, b] = [p, q, v];
			break;
		case 4:
			[r, g, b] = [t, p, v];
			break;
		default:
			[r, g, b] = [v, p, q];
			break;
	}
	return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

/**
 * Domain-coloring color for a value w = f(z), as RGBA bytes.
 *
 * - Hue encodes arg(w): positive reals are red, positive imaginary yellow-green,
 *   negative reals cyan, negative imaginary violet.
 * - "bands": brightness ramps up within each power of two of |w|, so the bands
 *   crowd together around zeros and poles (an "enhanced phase portrait").
 * - "plain": zeros are black, poles are white, |w| = 1 is full color.
 * - "phase": hue only.
 *
 * Infinite values (poles hit exactly) are white. NaN is fully transparent.
 */
export function domainColor(re: number, im: number, style: ComplexStyle): [number, number, number, number] {
	if (Number.isNaN(re) || Number.isNaN(im)) {
		return [0, 0, 0, 0];
	}
	if (!Number.isFinite(re) || !Number.isFinite(im)) {
		return [255, 255, 255, 255];
	}

	const hue = Math.atan2(im, re) / (2 * Math.PI);
	const mod = Math.hypot(re, im);

	if (style === "phase") {
		const [r, g, b] = hsvToRgb(hue, 0.85, 0.95);
		return [r, g, b, 255];
	}

	if (style === "plain") {
		if (mod === 0) return [0, 0, 0, 255];
		// Lightness 0 at zeros, 0.5 at |w| = 1, 1 at poles; HSL -> HSV.
		const l = (2 / Math.PI) * Math.atan(mod);
		const sHsl = 0.95;
		const v = l + sHsl * Math.min(l, 1 - l);
		const s = v === 0 ? 0 : 2 * (1 - l / v);
		const [r, g, b] = hsvToRgb(hue, s, v);
		return [r, g, b, 255];
	}

	// "bands"
	if (mod === 0) return [0, 0, 0, 255];
	const logMod = Math.log2(mod);
	const frac = logMod - Math.floor(logMod);
	const v = 0.6 + 0.4 * frac;
	const [r, g, b] = hsvToRgb(hue, 0.8, v);
	return [r, g, b, 255];
}

/** Formats a number for the hover badge: fixed decimals, compact for huge values. */
function fmt(n: number, digits: number): string {
	if (!Number.isFinite(n)) return n > 0 ? "∞" : n < 0 ? "−∞" : "NaN";
	if (Math.abs(n) >= 1e5) return n.toExponential(2);
	return n.toFixed(digits);
}

/** Formats a complex number as "a + bi" / "a − bi". */
export function formatComplex(re: number, im: number, digits = 2): string {
	if (Number.isNaN(re) || Number.isNaN(im)) return "undefined";
	if (!Number.isFinite(re) || !Number.isFinite(im)) return "∞";
	const sign = im < 0 || Object.is(im, -0) ? "−" : "+";
	return `${fmt(re, digits)} ${sign} ${fmt(Math.abs(im), digits)}i`;
}

/** Tick label for the imaginary axis: 1 -> "i", -1 -> "−i", 2 -> "2i", 0.5 -> "0.5i". */
export function formatImaginaryTick(val: number): string {
	const abs = Math.abs(val);
	const body = abs === 1 ? "i" : `${abs}i`;
	return val < 0 ? `−${body}` : body;
}

/** True if the (already normalised) expression uses the complex variable z as a symbol. */
export function usesComplexVariable(expr: string): boolean {
	return /(?:^|[^A-Za-z0-9_])z(?![A-Za-z0-9_])/.test(expr);
}

/**
 * Chooses the SVG plot height so that one unit on the real axis has the same
 * length as one unit on the imaginary axis (circles stay circles).
 */
export function equalAspectPlotHeight(
	plotWidth: number,
	xSpan: number,
	ySpan: number,
	minHeight: number,
	maxHeight: number
): number {
	if (!(xSpan > 0) || !(ySpan > 0)) return minHeight;
	const h = (plotWidth * ySpan) / xSpan;
	return Math.max(minHeight, Math.min(maxHeight, Math.round(h)));
}

// ---------------------------------------------------------------------------
// Fast Riemann zeta for complex arguments.
//
// mathjs' zeta is accurate but needs ~1 ms per complex evaluation, far too slow
// for a domain coloring (~10^5 evaluations). This version uses
//   - Borwein's alternating-series algorithm for the Dirichlet eta function
//     when Re(s) >= 1/2:  zeta(s) = eta(s) / (1 - 2^(1-s)),
//   - the functional equation when Re(s) < 1/2, computed in log space so the
//     large factors sin(pi s / 2) and Gamma(1 - s) do not overflow.
// Checked against mpmath: ~1e-12 relative error for |Im s| <= 250; beyond |Im s| ≈ 300
// the term count is capped and accuracy degrades.
// ---------------------------------------------------------------------------

const LN2 = Math.LN2;
const LNPI = Math.log(Math.PI);
const BORWEIN_MAX_N = 300; // d_n ~ 5.83^n stays below the double range up to here

const borweinCache = new Map<number, Float64Array>();

/** Coefficients c_k = (d_n - d_k) / d_n * (-1)^k, so eta(s) ≈ Σ c_k (k+1)^(-s). */
function borweinCoefficients(n: number): Float64Array {
	const cached = borweinCache.get(n);
	if (cached) return cached;
	const d = new Float64Array(n + 1);
	let term = 1; // i = 0 term of d_k: n (n-1)! 4^0 / (n! 0!) = 1
	let sum = 1;
	d[0] = 1;
	for (let i = 1; i <= n; i++) {
		term *= (4 * (n + i - 1) * (n - i + 1)) / (2 * i * (2 * i - 1));
		sum += term;
		d[i] = sum;
	}
	const dn = d[n];
	const c = new Float64Array(n);
	for (let k = 0; k < n; k++) {
		c[k] = ((k % 2 === 0 ? 1 : -1) * (dn - d[k])) / dn;
	}
	borweinCache.set(n, c);
	return c;
}

/** Number of Borwein terms for ~1e-12 accuracy at height t. */
function borweinTerms(t: number): number {
	return Math.min(BORWEIN_MAX_N, Math.ceil(0.9 * Math.abs(t) + 25));
}

function cDiv(a: ComplexParts, b: ComplexParts): ComplexParts {
	const den = b.re * b.re + b.im * b.im;
	return { re: (a.re * b.re + a.im * b.im) / den, im: (a.im * b.re - a.re * b.im) / den };
}

function cLog(a: ComplexParts): ComplexParts {
	return { re: Math.log(Math.hypot(a.re, a.im)), im: Math.atan2(a.im, a.re) };
}

/** zeta(s) for Re(s) >= 1/2 via Borwein's algorithm. */
function zetaRight(s: ComplexParts): ComplexParts {
	const n = borweinTerms(s.im);
	const c = borweinCoefficients(n);
	let er = 0;
	let ei = 0;
	for (let k = 0; k < n; k++) {
		// (k+1)^(-s) = exp(-s ln(k+1))
		const l = Math.log(k + 1);
		const mag = Math.exp(-s.re * l) * c[k];
		const ang = -s.im * l;
		er += mag * Math.cos(ang);
		ei += mag * Math.sin(ang);
	}
	// 1 - 2^(1-s)
	const m = Math.exp((1 - s.re) * LN2);
	const a = -s.im * LN2;
	const den = { re: 1 - m * Math.cos(a), im: -m * Math.sin(a) };
	return cDiv({ re: er, im: ei }, den);
}

// Lanczos approximation (g = 7, n = 9) for log Gamma, valid for Re(z) >= 1/2.
const LANCZOS = [
	0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
	-176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
	1.5056327351493116e-7,
];

function logGammaRight(z: ComplexParts): ComplexParts {
	const zr = z.re - 1;
	const zi = z.im;
	let sr = LANCZOS[0];
	let si = 0;
	for (let k = 1; k < 9; k++) {
		const dr = zr + k;
		const den = dr * dr + zi * zi;
		sr += (LANCZOS[k] * dr) / den;
		si -= (LANCZOS[k] * zi) / den;
	}
	const tr = zr + 7.5;
	const ti = zi;
	const lt = cLog({ re: tr, im: ti });
	const ls = cLog({ re: sr, im: si });
	// 0.5 ln(2π) + (z - 1 + 0.5) ln t - t + ln s
	const ar = zr + 0.5;
	return {
		re: 0.5 * Math.log(2 * Math.PI) + ar * lt.re - zi * lt.im - tr + ls.re,
		im: ar * lt.im + zi * lt.re - ti + ls.im,
	};
}

/** log sin(w), stable for large |Im w|. Imaginary part is only defined mod 2π. */
function logSin(w: ComplexParts): ComplexParts {
	// sin w = (e^{iw} - e^{-iw}) / 2i; for large |y| one exponential dominates:
	// y > 0: sin w ≈ e^{y - ix} · (i/2);  y < 0: sin w ≈ e^{-y + ix} · (-i/2).
	if (w.im > 20) return { re: w.im - LN2, im: -w.re + Math.PI / 2 };
	if (w.im < -20) return { re: -w.im - LN2, im: w.re - Math.PI / 2 };
	return cLog({
		re: Math.sin(w.re) * Math.cosh(w.im),
		im: Math.cos(w.re) * Math.sinh(w.im),
	});
}

/** Riemann zeta function for complex s. Returns ±Infinity at the pole s = 1. */
export function zetaComplex(s: ComplexParts): ComplexParts {
	if (Number.isNaN(s.re) || Number.isNaN(s.im)) return { re: NaN, im: NaN };
	if (s.re === 1 && s.im === 0) return { re: Infinity, im: 0 };
	if (s.re === 0 && s.im === 0) return { re: -0.5, im: 0 };
	if (s.re >= 0.5) return zetaRight(s);

	// Functional equation: zeta(s) = 2^s π^(s-1) sin(πs/2) Γ(1-s) zeta(1-s)
	const one = { re: 1 - s.re, im: -s.im };
	if (s.im === 0 && s.re < 0 && s.re % 2 === 0) return { re: 0, im: 0 }; // trivial zeros
	const ls = logSin({ re: (Math.PI * s.re) / 2, im: (Math.PI * s.im) / 2 });
	const lg = logGammaRight(one);
	const z1 = zetaRight(one);
	const lz = cLog(z1);
	const lr = s.re * LN2 + (s.re - 1) * LNPI + ls.re + lg.re + lz.re;
	const li = s.im * LN2 + s.im * LNPI + ls.im + lg.im + lz.im;
	const mag = Math.exp(lr);
	return { re: mag * Math.cos(li), im: mag * Math.sin(li) };
}

// ---------------------------------------------------------------------------
// Error function for complex arguments (mathjs' erf is real-only).
//   - Power series erf z = 2/√π Σ (-1)^n z^(2n+1) / (n! (2n+1)) where it is
//     well conditioned: |z| < 3, or close to the imaginary axis (|Re z| < 1.5),
//     where the terms do not cancel much.
//   - Elsewhere (Re z ≥ 1.5, |z| ≥ 3) the continued fraction
//     erfc z = e^(-z²)/√π · 1/(z + (1/2)/(z + 1/(z + (3/2)/(z + 2/(z + ...)))))
//     and erf z = 1 - erfc z, with erf(-z) = -erf(z) for Re z < 0.
// ---------------------------------------------------------------------------

const TWO_OVER_SQRT_PI = 2 / Math.sqrt(Math.PI);

function cMul(a: ComplexParts, b: ComplexParts): ComplexParts {
	return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}

function erfSeries(z: ComplexParts): ComplexParts {
	const z2 = cMul(z, z);
	// term_n = (-1)^n z^(2n+1) / n!
	let term = { re: z.re, im: z.im };
	let sum = { re: z.re, im: z.im };
	for (let n = 1; n < 800; n++) {
		term = cMul(term, z2);
		term = { re: -term.re / n, im: -term.im / n };
		const add = { re: term.re / (2 * n + 1), im: term.im / (2 * n + 1) };
		sum = { re: sum.re + add.re, im: sum.im + add.im };
		if (Math.hypot(add.re, add.im) <= 1e-17 * Math.hypot(sum.re, sum.im)) break;
	}
	return { re: TWO_OVER_SQRT_PI * sum.re, im: TWO_OVER_SQRT_PI * sum.im };
}

function erfcContinuedFraction(z: ComplexParts): ComplexParts {
	// Evaluate bottom-up: t = z + (k/2) / t for k = K..1, then erfc = e^(-z²)/√π / t.
	let t = { re: z.re, im: z.im };
	for (let k = 120; k >= 1; k--) {
		const q = cDiv({ re: k / 2, im: 0 }, t);
		t = { re: z.re + q.re, im: z.im + q.im };
	}
	const z2 = cMul(z, z);
	const m = Math.exp(-z2.re) / Math.sqrt(Math.PI);
	const e = { re: m * Math.cos(-z2.im), im: m * Math.sin(-z2.im) };
	return cDiv(e, t);
}

/** Error function erf(z) for complex z. */
export function erfComplex(z: ComplexParts): ComplexParts {
	if (Number.isNaN(z.re) || Number.isNaN(z.im)) return { re: NaN, im: NaN };
	if (z.re < 0) {
		const w = erfComplex({ re: -z.re, im: -z.im });
		return { re: -w.re, im: -w.im };
	}
	if (Math.hypot(z.re, z.im) < 3 || z.re < 1.5) return erfSeries(z);
	const c = erfcContinuedFraction(z);
	return { re: 1 - c.re, im: -c.im };
}
