import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
	cauchyCoefficients,
	derivativeAt,
	evalPolynomial,
	numericDerivative,
	riemannSum,
	taylorCoefficients,
	UnsupportedError,
} from "../src/calculus.ts";
import { marchingSquares, niceLevels, sampleGrid, viridis } from "../src/implicit.ts";
import { fieldArrows, isPhaseLine, parsePhaseSystem, traceOrbit } from "../src/fields.ts";
import {
	formatSliderValue,
	niceSliderStep,
	parseParameterLine,
	parseSliderSpec,
	stripInlineComment,
} from "../src/params.ts";
import { erfComplex } from "../src/complex.ts";

const require = createRequire(import.meta.url);
const { parse } = require("mathjs");

const ctx = { scope: {} as Record<string, unknown>, defs: new Map() };
const close = (a: number, b: number, tol = 1e-12) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// ---------- calculus ----------

test("taylorCoefficients: exp, sin, 1/(1-x) at 0", () => {
	const e = taylorCoefficients(parse("exp(x)"), "x", 0, 8, ctx);
	let f = 1;
	e.forEach((c, k) => {
		if (k > 0) f *= k;
		assert.ok(close(c, 1 / f), `exp c${k}=${c}`);
	});
	const s = taylorCoefficients(parse("sin(x)"), "x", 0, 7, ctx);
	assert.deepEqual(s.map((c) => Number(c.toFixed(12))), [0, 1, 0, -1 / 6, 0, 1 / 120, 0, -1 / 5040].map((c) => Number(c.toFixed(12))));
	const g = taylorCoefficients(parse("1/(1 - x)"), "x", 0, 10, ctx);
	assert.ok(g.every((c) => close(c, 1)));
});

test("taylorCoefficients handles powers, roots, logs, inverse trig and implicit products", () => {
	// sqrt(1 + x) = 1 + x/2 - x^2/8 + x^3/16
	const r = taylorCoefficients(parse("sqrt(1 + x)"), "x", 0, 3, ctx);
	assert.ok(close(r[1], 0.5) && close(r[2], -0.125) && close(r[3], 1 / 16));
	// ln(x) at 1: (x-1) - (x-1)^2/2 + ...
	const l = taylorCoefficients(parse("ln(x)"), "x", 1, 3, ctx);
	assert.ok(close(l[0], 0) && close(l[1], 1) && close(l[2], -0.5) && close(l[3], 1 / 3));
	// atan'(x) = 1/(1+x^2); at x = 1 → 1/2
	assert.ok(close(derivativeAt(parse("atan(x)"), "x", 1, 1, ctx), 0.5));
	assert.ok(close(derivativeAt(parse("asin(x)"), "x", 0.5, 1, ctx), 1 / Math.sqrt(0.75)));
	// d/dx x^x at 2 = 4 (ln 2 + 1)
	assert.ok(close(derivativeAt(parse("x^x"), "x", 2, 1, ctx), 4 * (Math.log(2) + 1)));
	// implicit multiplication and parameters
	const withA = { scope: { a: 3 }, defs: new Map() };
	assert.ok(close(derivativeAt(parse("a x^2"), "x", 2, 1, withA), 12));
	// second derivative of tan at 0.3: 2 sec^2 tan
	const c = 1 / Math.cos(0.3);
	assert.ok(close(derivativeAt(parse("tan(x)"), "x", 0.3, 2, ctx), 2 * c * c * Math.tan(0.3), 1e-10));
});

test("taylorCoefficients inlines user functions, including derivatives of compositions", () => {
	const defs = new Map([["f", { param: "x", body: parse("x^3 + sin(x)") }]]);
	const c = { scope: {}, defs };
	// g(x) = f(2x): g'(x) = 2 f'(2x) = 2 (3 (2x)^2 + cos 2x); at x = 0.5 → 2 (3 + cos 1)
	assert.ok(close(derivativeAt(parse("f(2x)"), "x", 0.5, 1, c), 2 * (3 + Math.cos(1))));
});

test("taylorCoefficients rejects unsupported functions and singular points", () => {
	assert.throws(() => taylorCoefficients(parse("gamma(x)"), "x", 1, 3, ctx), UnsupportedError);
	assert.throws(() => taylorCoefficients(parse("abs(x)"), "x", 0, 2, ctx), RangeError);
	assert.throws(() => taylorCoefficients(parse("sqrt(x)"), "x", 0, 2, ctx), RangeError);
});

test("high-order Taylor stays accurate (degree 20 of exp at 1)", () => {
	const c = taylorCoefficients(parse("exp(x)"), "x", 1, 20, ctx);
	assert.ok(close(evalPolynomial(c, 1, 2), Math.E ** 2, 1e-9));
});

test("cauchyCoefficients matches the series for an analytic function", () => {
	const f = (re: number, im: number) => ({ re: Math.exp(re) * Math.cos(im), im: Math.exp(re) * Math.sin(im) });
	const c = cauchyCoefficients(f, 0, 6);
	let fact = 1;
	c.forEach((v, k) => {
		if (k > 0) fact *= k;
		assert.ok(close(v, 1 / fact, 1e-12), `c${k}=${v}`);
	});
});

test("numericDerivative", () => {
	assert.ok(close(numericDerivative(Math.sin, 1, 1), Math.cos(1), 1e-9));
	assert.ok(close(numericDerivative(Math.exp, 1, 2), Math.E, 1e-5));
});

test("riemannSum rules on x^2 over [0, 2] with 4 pieces", () => {
	const f = (x: number) => x * x;
	assert.ok(close(riemannSum(f, 0, 2, 4, "left").sum, 1.75));
	assert.ok(close(riemannSum(f, 0, 2, 4, "right").sum, 3.75));
	assert.ok(close(riemannSum(f, 0, 2, 4, "mid").sum, 2.625));
	assert.ok(close(riemannSum(f, 0, 2, 4, "trapezoid").sum, 2.75));
	// monotone on [0, 2]: lower = left, upper = right
	assert.ok(close(riemannSum(f, 0, 2, 4, "lower").sum, 1.75));
	assert.ok(close(riemannSum(f, 0, 2, 4, "upper").sum, 3.75));
	assert.equal(riemannSum(f, 0, 2, 4, "mid").pieces.length, 4);
	assert.ok(Number.isNaN(riemannSum((x) => 1 / (x - 1), 0, 2, 2, "right").sum));
});

// ---------- implicit curves ----------

test("marchingSquares traces the unit circle as one closed loop", () => {
	const n = 80;
	const grid = sampleGrid((x, y) => x * x + y * y, -2, 2, -2, 2, n, n);
	const lines = marchingSquares(grid, 1);
	assert.equal(lines.length, 1);
	const loop = lines[0];
	const first = loop[0];
	const last = loop[loop.length - 1];
	assert.ok(Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9, "closed");
	for (const [gi, gj] of loop) {
		const x = -2 + (4 * gi) / n;
		const y = -2 + (4 * gj) / n;
		assert.ok(Math.abs(Math.hypot(x, y) - 1) < 0.01);
	}
});

test("marchingSquares drops fake crossings at poles", () => {
	// x*y = 1 ⇔ y = 1/x; F = y - 1/x changes sign across x = 0 through a pole.
	const n = 60;
	const F = (x: number, y: number) => y - 1 / x;
	const x0 = -3.05;
	const y0 = -3;
	const step = 6 / n;
	const grid = sampleGrid(F, x0, x0 + 6, y0, y0 + 6, n, n);
	const lines = marchingSquares(grid, 0, (gi, gj) => F(x0 + gi * step, y0 + gj * step));
	assert.equal(lines.length, 2, "two branches, no vertical line at x = 0");
	for (const line of lines) {
		for (const [gi] of line) assert.ok(Math.abs(x0 + gi * step) > 0.2);
	}
});

test("niceLevels and viridis", () => {
	const vals = Array.from({ length: 101 }, (_, i) => i / 10); // 0..10
	const levels = niceLevels(vals, 10);
	assert.ok(levels.length >= 8 && levels.length <= 12, String(levels));
	assert.ok(levels.every((l, i) => i === 0 || l > levels[i - 1]));
	assert.deepEqual(viridis(0), [68, 1, 84]);
	assert.deepEqual(viridis(1), [253, 231, 37]);
	assert.deepEqual(viridis(2), [253, 231, 37]);
});

// ---------- fields ----------

test("parsePhaseSystem and isPhaseLine", () => {
	assert.ok(isPhaseLine("x' = y"));
	assert.ok(isPhaseLine("dx/dt = y"));
	assert.ok(!isPhaseLine("x = 3"));
	assert.deepEqual(parsePhaseSystem(["x' = y", "y' = -sin(x)", "(1, 0)"]), {
		p: "y",
		q: "-sin(x)",
		rest: ["(1, 0)"],
	});
	assert.equal(parsePhaseSystem(["x' = y", "z = 2"]), null);
});

test("traceOrbit closes the circle of a centre and stops at a sink", () => {
	const box = { xMin: -2, xMax: 2, yMin: -2, yMax: 2 };
	const orbit = traceOrbit((x, y) => [-y, x], 1, 0, 1, box, 0.004);
	const last = orbit[orbit.length - 1];
	assert.deepEqual(last, [1, 0], "closed orbit ends at its start");
	for (const [x, y] of orbit) assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-6);
	const sink = traceOrbit((x, y) => [-x, -y], 1, 1, 1, box, 0.004);
	const end = sink[sink.length - 1];
	assert.ok(Math.hypot(end[0], end[1]) < 0.02, `ended at ${end}`);
	// Backwards from a sink the orbit leaves the window and stops.
	const out = traceOrbit((x, y) => [-x, -y], 1, 1, -1, box, 0.004);
	const e2 = out[out.length - 1];
	assert.ok(Math.abs(e2[0]) > 2 || Math.abs(e2[1]) > 2);
});

test("fieldArrows: unit arrows all equal, scaled arrows proportional", () => {
	const box = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
	const unit = fieldArrows((x, y) => [x, y], box, 4, 4, true);
	const lens = unit.map((a) => Math.hypot(a.x1 - a.x0, a.y1 - a.y0));
	assert.ok(lens.every((l) => Math.abs(l - lens[0]) < 1e-12));
	const scaled = fieldArrows((x, y) => [x, y], box, 4, 4, false);
	const sl = scaled.map((a) => Math.hypot(a.x1 - a.x0, a.y1 - a.y0));
	assert.ok(Math.max(...sl) / Math.min(...sl) > 2.5);
});

// ---------- params ----------

test("stripInlineComment keeps primes and quoted labels", () => {
	assert.equal(stripInlineComment("x^2 // parabola"), "x^2");
	assert.equal(stripInlineComment("y' = x // ode"), "y' = x");
	assert.equal(stripInlineComment(`x^2 ["a // b"] // c`), `x^2 ["a // b"]`);
	assert.equal(stripInlineComment("f'(x) + 1"), "f'(x) + 1");
	assert.equal(stripInlineComment("d/dx(x^2)"), "d/dx(x^2)");
});

test("parseParameterLine only matches parameters", () => {
	assert.deepEqual(parseParameterLine("a = 2"), { name: "a", expr: "2", options: "" });
	assert.deepEqual(parseParameterLine("k = 1 [slider: 0..5, step: 0.5]"), {
		name: "k",
		expr: "1",
		options: "slider: 0..5, step: 0.5",
	});
	for (const s of ["y = 2", "x = 3", "r = 2", "w = 2", "g = x^2", "a = sin(t)", "x^2 + y^2 = 1", "f(x) = 2"]) {
		assert.equal(parseParameterLine(s), null, s);
	}
	assert.ok(parseParameterLine("omega = 2pi")); // "pi" contains no free x/y/z/t
});

test("parseSliderSpec", () => {
	const ev = (s: string) => Number(s.replace("pi", String(Math.PI)));
	assert.equal(parseSliderSpec("", 1, ev), null);
	assert.deepEqual(parseSliderSpec("slider: 0..2, step: 0.5", 1, ev), { min: 0, max: 2, step: 0.5 });
	const s = parseSliderSpec("slider", 1, ev);
	assert.ok(s && s.min === -4 && s.max === 6);
	assert.throws(() => parseSliderSpec("slider: 3..1", 1, ev));
	assert.deepEqual(parseSliderSpec("slider: 0..2, play", 1, ev), { min: 0, max: 2, step: 0.01, play: true, duration: 5 });
	assert.deepEqual(parseSliderSpec("slider: 0..2, duration: 3s, bounce", 1, ev), {
		min: 0, max: 2, step: 0.01, play: true, duration: 3, bounce: true,
	});
	assert.equal(parseSliderSpec("play: 2", 1, ev)?.duration, 2); // play implies slider
	assert.throws(() => parseSliderSpec("slider, duration: 0", 1, ev));
	assert.equal(niceSliderStep(10), 0.05);
	assert.equal(formatSliderValue(1.23456, 0.01), "1.23");
	assert.equal(formatSliderValue(3, 1), "3");
});

test("erfComplex agrees with the real erf and known complex values", () => {
	for (const x of [0, 0.3, 1, 2.5, 4, -1.2]) {
		const w = erfComplex({ re: x, im: 0 });
		const ref = x === 0 ? 0 : Math.sign(x) * (1 - erfcReal(Math.abs(x)));
		assert.ok(Math.abs(w.re - ref) < 1e-13 && Math.abs(w.im) < 1e-15, `erf(${x})`);
	}
	// mpmath: erf(1+1j) = 1.3161512816979477 + 0.19045346923783471j
	const w = erfComplex({ re: 1, im: 1 });
	assert.ok(Math.abs(w.re - 1.3161512816979477) < 1e-13 && Math.abs(w.im - 0.19045346923783471) < 1e-13);
	// mpmath: erf(3+2j) = 0.9989632788568172 - 1.1546724379290603e-05j (continued-fraction branch)
	const v = erfComplex({ re: 3, im: 2 });
	assert.ok(Math.abs(v.re - 0.9989632788568172) < 1e-13 && Math.abs(v.im + 1.1546724379290603e-5) < 1e-15, `${v.re} ${v.im}`);
});

/** erfc for x ≥ 0 via a high-accuracy continued fraction (reference only). */
function erfcReal(x: number): number {
	if (x < 3) {
		// series for erf
		let term = x;
		let sum = x;
		for (let n = 1; n < 200; n++) {
			term *= (-x * x) / n;
			sum += term / (2 * n + 1);
		}
		return 1 - (2 / Math.sqrt(Math.PI)) * sum;
	}
	let t = x;
	for (let k = 200; k >= 1; k--) t = x + k / 2 / t;
	return Math.exp(-x * x) / Math.sqrt(Math.PI) / t;
}
