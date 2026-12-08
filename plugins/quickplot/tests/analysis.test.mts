import { test } from "node:test";
import assert from "node:assert/strict";
import {
	classifyPoint,
	findDiscontinuities,
	findExtrema,
	findInflections,
	findRoots,
	formatCoordinate,
	makeAntiderivative,
	parsePiecewise,
	piecewiseToConditional,
} from "../src/analysis.ts";
import {
	fitEqualAspect,
	formatPiMultiple,
	formatPow10,
	logRange,
	logTicks,
	parseAxisOption,
	defaultAxisOptions,
	piTicks,
	splitMath,
	texToPlain,
} from "../src/axes.ts";

const close = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// ---------- antiderivative ----------

test("antiderivative of polynomials and sin is exact to rounding", () => {
	const F = makeAntiderivative((x) => 3 * x * x, 0);
	for (const x of [-7.3, -1, 0, 0.5, 2, 13.37]) assert.ok(close(F(x), x ** 3, 1e-12), `x=${x}`);
	const G = makeAntiderivative(Math.sin, 1);
	for (const x of [-5, 0, 1, 3.3, 40]) assert.ok(close(G(x), Math.cos(1) - Math.cos(x), 1e-11), `x=${x}`);
});

test("antiderivative across a pole is undefined, before it is fine", () => {
	const F = makeAntiderivative((x) => 1 / x, 1);
	assert.ok(close(F(Math.E), 1, 1e-10));
	assert.ok(Number.isNaN(F(-1)) || !Number.isFinite(F(-1)) || Math.abs(F(-1)) > 5);
});

test("definite integral of exp(-x²) over a wide interval is √π", () => {
	const F = makeAntiderivative((x) => Math.exp(-x * x), -10, 20 / 4000);
	assert.ok(close(F(10), Math.sqrt(Math.PI), 1e-12));
});

// ---------- roots, extrema, inflections ----------

test("roots: simple, double, and none across a pole", () => {
	const r = findRoots((x) => x * x - 2, -5, 5);
	assert.equal(r.length, 2);
	assert.ok(close(r[0], -Math.SQRT2) && close(r[1], Math.SQRT2));
	const d = findRoots((x) => (x - 1) ** 2, -5, 5, { touching: true });
	assert.deepEqual(d.map((x) => Math.round(x * 1e6) / 1e6), [1]);
	assert.deepEqual(findRoots((x) => 1 / x, -5, 5), []);
	const s = findRoots(Math.sin, -10, 10);
	assert.equal(s.length, 7);
	assert.ok(s.includes(0), "sin has a root at exactly 0");
});

test("roots are snapped to round values when exact", () => {
	const r = findRoots((x) => Math.floor(x) === 2 ? 0 : x - 2, 0, 5);
	assert.ok(r.every((x) => Number.isFinite(x)));
	const q = findRoots((x) => x * x * x - 8, -5, 5);
	assert.deepEqual(q, [2]);
});

test("extrema of x³ − 3x, |x| and none for x³", () => {
	const f = (x: number) => x ** 3 - 3 * x;
	const e = findExtrema(f, (x) => 3 * x * x - 3, -5, 5);
	assert.deepEqual(e.map((p) => [p.kind, p.x]), [["max", -1], ["min", 1]]);
	const a = findExtrema(Math.abs, (x) => Math.sign(x), -5, 5);
	assert.equal(a.length, 1);
	assert.equal(a[0].kind, "min");
	assert.ok(Math.abs(a[0].x) < 1e-9);
	assert.equal(findExtrema((x) => x ** 3, (x) => 3 * x * x, -5, 5).length, 0);
	// 1/x² has f' changing sign at its pole: not an extremum.
	assert.equal(findExtrema((x) => 1 / x ** 2, (x) => -2 / x ** 3, -5, 5).length, 0);
});

test("inflection points of sin and x³", () => {
	const s = findInflections(Math.sin, (x) => -Math.sin(x), -4, 4);
	assert.deepEqual(s.map((p) => Math.round(p.x * 1e9) / 1e9), [-Math.round(Math.PI * 1e9) / 1e9, 0, Math.round(Math.PI * 1e9) / 1e9]);
	const c = findInflections((x) => x ** 3, (x) => 6 * x, -2, 2);
	assert.deepEqual(c.map((p) => p.x), [0]);
	// f'' = 12x² touches 0 at a sample without changing sign: no inflection.
	assert.equal(findInflections((x) => x ** 4, (x) => 12 * x * x, -15, 15).length, 0);
});

// ---------- discontinuities ----------

test("classifies poles, jumps, holes and removable points", () => {
	assert.equal(classifyPoint((x) => 1 / x, 0, 30, 10)?.kind, "asymptote");
	assert.equal(classifyPoint((x) => 1 / (x * x), 0, 30, 10)?.kind, "asymptote");
	const j = classifyPoint(Math.floor, 2, 30, 10);
	assert.equal(j?.kind, "jump");
	assert.equal(j?.left, 1);
	assert.equal(j?.right, 2);
	assert.equal(j?.value, 2);
	const h = classifyPoint((x) => Math.sin(x) / x, 0, 30, 10);
	assert.equal(h?.kind, "hole");
	assert.ok(close(h?.left ?? 0, 1, 1e-9));
	const r = classifyPoint((x) => (x === 0 ? 3 : x * x), 0, 30, 10);
	assert.equal(r?.kind, "removable");
	assert.equal(classifyPoint((x) => x * x, 1, 30, 10), null);
	assert.equal(classifyPoint((x) => Math.atan(1000 * x), 0, 30, 10), null, "steep but continuous");
	assert.equal(classifyPoint((x) => Math.sin(1 / x), 0, 30, 10), null, "oscillating: no limits");
});

test("finds every jump of floor and the poles of tan", () => {
	const fl = findDiscontinuities(Math.floor, -3.5, 3.5, 10);
	assert.deepEqual(fl.map((d) => d.x), [-3, -2, -1, 0, 1, 2, 3]);
	assert.ok(fl.every((d) => d.kind === "jump" && d.value === d.right));
	const t = findDiscontinuities(Math.tan, -5, 5, 10);
	assert.deepEqual(
		t.map((d) => [d.kind, Math.round(d.x * 1e6) / 1e6]),
		[-3, -1, 1, 3].map((k) => ["asymptote", Math.round(((k * Math.PI) / 2) * 1e6) / 1e6])
	);
	assert.equal(findDiscontinuities((x) => x ** 3, -15, 15, 10).length, 0, "no false jumps for x³");
	assert.equal(findDiscontinuities((x) => Math.atan(50 * x), -15, 15, 10).length, 0);
});

test("regressions: sign at a sample, one asymptote for 1/x², kinks", () => {
	// A sample lands exactly on 0, where sign is 0: the jump is split over two steps.
	const s = findDiscontinuities(Math.sign, -15, 15, 10);
	assert.deepEqual(s.map((d) => [d.x, d.kind, d.left, d.right, d.value]), [[0, "jump", -1, 1, 0]]);
	assert.deepEqual(findDiscontinuities((x) => 1 / (x * x), -15, 15, 10, [0]).map((d) => [d.x, d.kind]), [[0, "asymptote"]]);
	// f' of |x - 1| is undefined exactly at the kink.
	const e = findExtrema((x) => Math.abs(x - 1), (x) => (x === 1 ? NaN : Math.sign(x - 1)), -15, 15);
	assert.deepEqual(e.map((p) => [p.kind, p.x, p.y]), [["min", 1, 0]]);
	// f = x² left of 0, √x right of 0, with an inexact derivative near the kink: snapped to 0.
	const f = (x: number) => (x <= 0 ? x * x : Math.sqrt(x));
	const df = (x: number) => (Math.abs(x) < 1e-3 ? -1e-3 + x : x <= 0 ? 2 * x : 0.5 / Math.sqrt(x));
	assert.deepEqual(findExtrema(f, df, -15, 15).map((p) => [p.kind, p.x]), [["min", 0]]);
});

test("holes need a hint when no sample hits them", () => {
	const f = (x: number) => (x * x - 1) / (x - 1);
	assert.equal(findDiscontinuities(f, -3.3, 3.1, 10).length, 0);
	const d = findDiscontinuities(f, -3.3, 3.1, 10, [1]);
	assert.equal(d.length, 1);
	assert.equal(d[0].kind, "hole");
	assert.ok(close(d[0].left ?? 0, 2, 1e-6));
});

// ---------- piecewise ----------

test("piecewise parsing and conditional form", () => {
	const p = parsePiecewise("{x < 0: -x, 0 <= x < 2: x^2, 4}");
	assert.deepEqual(p, [
		{ cond: "x < 0", expr: "-x" },
		{ cond: "0 <= x < 2", expr: "x^2" },
		{ cond: null, expr: "4" },
	]);
	assert.equal(piecewiseToConditional(p ?? []), "((x < 0) ? (-x) : ((0 <= x < 2) ? (x^2) : (4)))");
	assert.equal(piecewiseToConditional(parsePiecewise("{x ≥ 1: f(x, 2)}") ?? []), "((x >= 1) ? (f(x, 2)) : NaN)");
	assert.deepEqual(parsePiecewise("{x<0: 1, else: 2}")?.[1], { cond: null, expr: "2" });
	assert.equal(parsePiecewise("x^2"), null);
	assert.throws(() => parsePiecewise("{1, x < 0: 2}"));
});

test("coordinates format compactly", () => {
	assert.equal(formatCoordinate(2), "2");
	assert.equal(formatCoordinate(-1.9999999999999), "−2");
	assert.equal(formatCoordinate(Math.SQRT2), "1.414");
	assert.equal(formatCoordinate(-1e-15), "0");
});

// ---------- axes ----------

test("π ticks", () => {
	assert.equal(formatPiMultiple(1, 1), "π");
	assert.equal(formatPiMultiple(-1, 2), "−π/2");
	assert.equal(formatPiMultiple(6, 4), "3π/2");
	assert.equal(formatPiMultiple(4, 2), "2π");
	assert.deepEqual(piTicks(-7, 7).map((t) => t.label), ["−2π", "−3π/2", "−π", "−π/2", "π/2", "π", "3π/2", "2π"]);
	assert.deepEqual(piTicks(-20, 20).map((t) => t.label), ["−6π", "−4π", "−2π", "2π", "4π", "6π"]);
	assert.ok(close(piTicks(0, 4).find((t) => t.label === "π")?.value ?? 0, Math.PI));
});

test("log ticks, labels and ranges", () => {
	assert.equal(formatPow10(-2), "0.01");
	assert.equal(formatPow10(3), "1000");
	assert.equal(formatPow10(-6), "10⁻⁶");
	assert.equal(formatPow10(12), "10¹²");
	const t = logTicks(0.1, 100);
	assert.deepEqual(t.filter((x) => !x.minor).map((x) => x.label), ["0.1", "1", "10", "100"]);
	assert.equal(t.filter((x) => x.minor).length, 8 * 3);
	assert.ok(logTicks(1e-10, 1e10).filter((x) => !x.minor).length <= 11);
	assert.deepEqual(logRange([0.5, 3, 70], [1, 10]), [0.1, 100]);
	assert.deepEqual(logRange([-1, 0], [1, 10]), [1, 10]);
});

test("equal aspect widens the window instead of cropping it", () => {
	const a = fitEqualAspect({ xMin: -15, xMax: 15, yMin: -5, yMax: 5 }, 920, 160, 920);
	assert.equal(a.plotHeight, 307);
	const tall = fitEqualAspect({ xMin: -1, xMax: 1, yMin: -5, yMax: 5 }, 920, 160, 920);
	assert.equal(tall.plotHeight, 920);
	assert.ok(close(tall.window.xMax - tall.window.xMin, 10));
	const fixed = fitEqualAspect({ xMin: -3, xMax: 3, yMin: -2, yMax: 2 }, 920, 160, 920, 200);
	assert.ok(close((fixed.window.yMax - fixed.window.yMin) / 200, (fixed.window.xMax - fixed.window.xMin) / 920));
	assert.ok(fixed.window.yMax - fixed.window.yMin >= 4 - 1e-9 && fixed.window.xMax - fixed.window.xMin >= 6 - 1e-9);
});

test("axis option lines", () => {
	const o = defaultAxisOptions();
	assert.equal(parseAxisOption("aspect: equal", o), true);
	assert.equal(parseAxisOption("ticks: pi", o), true);
	assert.equal(parseAxisOption("log: y", o), true);
	assert.equal(parseAxisOption("xlabel: $t$ in s", o), true);
	assert.equal(parseAxisOption("x^2", o), false);
	assert.equal(parseAxisOption("range: [0, 1, 0, 1]", o), false);
	assert.deepEqual(o, { equalAspect: true, piX: true, piY: false, logX: false, logY: true, xLabel: "$t$ in s" });
	assert.throws(() => parseAxisOption("log: z", o));
	assert.throws(() => parseAxisOption("aspect: 2", o));
	const h = defaultAxisOptions();
	assert.equal(parseAxisOption("axes: off", h), true);
	assert.equal(parseAxisOption("grid: off", h), true);
	assert.ok(h.hideXAxis && h.hideYAxis && h.hideGrid);
	parseAxisOption("axes: x", h);
	assert.ok(!h.hideXAxis && h.hideYAxis);
	parseAxisOption("axis: y", h);
	assert.ok(h.hideXAxis && !h.hideYAxis);
	parseAxisOption("axes: on", h);
	parseAxisOption("grid: on", h);
	assert.ok(!h.hideXAxis && !h.hideYAxis && !h.hideGrid);
	assert.equal(parseAxisOption("grid(z^2)", h), false); // the conformal-grid item, not an option
	assert.throws(() => parseAxisOption("axes: z", h));
	assert.throws(() => parseAxisOption("grid: 5", h));
});

test("math in labels", () => {
	assert.deepEqual(splitMath("a $x^2$ b"), [
		{ math: false, text: "a " },
		{ math: true, text: "x^2" },
		{ math: false, text: " b" },
	]);
	assert.deepEqual(splitMath("costs \\$5"), [{ math: false, text: "costs $5" }]);
	assert.deepEqual(splitMath("half $open"), [{ math: false, text: "half " }, { math: false, text: "$open" }]);
	assert.equal(texToPlain("$f'(x) = \\frac{1}{x^2}$"), "f'(x) = 1/x²");
	assert.equal(texToPlain("$\\sin^2\\theta + a_n$"), "sin²θ + aₙ");
	assert.equal(texToPlain("$x^{10}$"), "x¹⁰");
	assert.equal(texToPlain("$e^{i\\pi}$"), "e^(iπ)");
});
