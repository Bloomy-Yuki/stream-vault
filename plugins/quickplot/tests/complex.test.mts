import { test } from "node:test";
import assert from "node:assert/strict";
import {
	domainColor,
	equalAspectPlotHeight,
	formatComplex,
	formatImaginaryTick,
	hsvToRgb,
	toComplexParts,
	usesComplexVariable,
	zetaComplex,
} from "../src/complex.ts";

test("toComplexParts accepts numbers and {re, im} objects", () => {
	assert.deepEqual(toComplexParts(2.5), { re: 2.5, im: 0 });
	assert.deepEqual(toComplexParts({ re: 1, im: -3 }), { re: 1, im: -3 });
	assert.equal(toComplexParts("1+i"), null);
	assert.equal(toComplexParts(undefined), null);
	assert.equal(toComplexParts([1, 2]), null);
});

test("hsvToRgb hits the primary hues", () => {
	assert.deepEqual(hsvToRgb(0, 1, 1), [255, 0, 0]);
	assert.deepEqual(hsvToRgb(1 / 3, 1, 1), [0, 255, 0]);
	assert.deepEqual(hsvToRgb(2 / 3, 1, 1), [0, 0, 255]);
	assert.deepEqual(hsvToRgb(-1 / 3, 1, 1), [0, 0, 255]); // wraps negative hues
	assert.deepEqual(hsvToRgb(0.5, 0, 0.5), [128, 128, 128]);
});

test("domainColor: argument sets the hue", () => {
	// Positive real axis is red, negative real axis is cyan (phase style ignores modulus).
	const pos = domainColor(1, 0, "phase");
	const neg = domainColor(-1, 0, "phase");
	assert.ok(pos[0] > pos[1] && pos[0] > pos[2], `expected red, got ${pos}`);
	assert.ok(neg[1] > neg[0] && neg[2] > neg[0], `expected cyan, got ${neg}`);
	// Same argument, different modulus: identical in phase style.
	assert.deepEqual(domainColor(5, 0, "phase"), pos);
});

test("domainColor: plain style maps zeros to black and large values to near white", () => {
	assert.deepEqual(domainColor(0, 0, "plain"), [0, 0, 0, 255]);
	const big = domainColor(1e6, 0, "plain");
	assert.ok(Math.min(big[0], big[1], big[2]) > 240, `expected near white, got ${big}`);
	const unit = domainColor(1, 0, "plain");
	assert.ok(unit[0] > 200 && unit[1] < 60, `expected saturated red at |w| = 1, got ${unit}`);
});

test("domainColor: bands repeat every power of two of the modulus", () => {
	assert.deepEqual(domainColor(1.5, 0, "bands"), domainColor(3, 0, "bands"));
	assert.deepEqual(domainColor(0.75, 0, "bands"), domainColor(1.5, 0, "bands"));
	// Brightness rises inside a band.
	const low = domainColor(1.01, 0, "bands");
	const high = domainColor(1.99, 0, "bands");
	assert.ok(high[0] > low[0], `expected brighter near the top of the band: ${low} vs ${high}`);
});

test("domainColor: poles are white, NaN is transparent", () => {
	assert.deepEqual(domainColor(Infinity, 0, "bands"), [255, 255, 255, 255]);
	assert.deepEqual(domainColor(0, -Infinity, "plain"), [255, 255, 255, 255]);
	assert.equal(domainColor(NaN, 0, "bands")[3], 0);
});

test("formatComplex", () => {
	assert.equal(formatComplex(1, 2), "1.00 + 2.00i");
	assert.equal(formatComplex(-0.5, -1.25), "-0.50 − 1.25i");
	assert.equal(formatComplex(Infinity, 0), "∞");
	assert.equal(formatComplex(NaN, 0), "undefined");
	assert.equal(formatComplex(123456, 0), "1.23e+5 + 0.00i");
});

test("formatImaginaryTick", () => {
	assert.equal(formatImaginaryTick(1), "i");
	assert.equal(formatImaginaryTick(-1), "−i");
	assert.equal(formatImaginaryTick(2), "2i");
	assert.equal(formatImaginaryTick(-0.5), "−0.5i");
});

test("usesComplexVariable only matches a standalone z", () => {
	assert.ok(usesComplexVariable("z^2 + 1"));
	assert.ok(usesComplexVariable("(z - 1)/(z + 1)"));
	assert.ok(usesComplexVariable("sin(z)"));
	assert.ok(usesComplexVariable("2*z"));
	assert.ok(!usesComplexVariable("x^2 + 1"));
	assert.ok(!usesComplexVariable("zeta(x)"));
	assert.ok(!usesComplexVariable("sinz")); // must be normalised to sin(z) first
	assert.ok(!usesComplexVariable("z2"));
});

test("equalAspectPlotHeight keeps unit lengths equal and clamps", () => {
	assert.equal(equalAspectPlotHeight(920, 6, 4, 160, 920), 613);
	assert.equal(equalAspectPlotHeight(920, 4, 4, 160, 920), 920);
	assert.equal(equalAspectPlotHeight(920, 4, 40, 160, 920), 920); // clamped high
	assert.equal(equalAspectPlotHeight(920, 40, 1, 160, 920), 160); // clamped low
	assert.equal(equalAspectPlotHeight(920, 0, 1, 160, 920), 160);
});

// Reference values from mpmath (30 digits).
const ZETA_REF: Array<[number, number, number, number]> = [
	[2, 1, 1.1503557032549028, -0.4375308659196079],
	[-3.5, 10, 5.840095012654973, 4.456240051847265], // functional-equation branch
	[0.5, 100, 2.692619885681324, -0.020386029602598162], // high on the critical line
	[-20, -15, 247085840.92198256, -4471747254.532151], // large |sin| and Gamma factors
	[0.3, 0, -0.904559257253984, 0],
];

test("zetaComplex matches mpmath", () => {
	for (const [re, im, vr, vi] of ZETA_REF) {
		const w = zetaComplex({ re, im });
		const rel = Math.hypot(w.re - vr, w.im - vi) / Math.hypot(vr, vi);
		assert.ok(rel < 1e-10, `zeta(${re}${im >= 0 ? "+" : ""}${im}i): relative error ${rel}`);
	}
});

test("zetaComplex special values", () => {
	assert.ok(Math.abs(zetaComplex({ re: 2, im: 0 }).re - Math.PI ** 2 / 6) < 1e-13);
	assert.ok(Math.abs(zetaComplex({ re: -1, im: 0 }).re + 1 / 12) < 1e-13);
	assert.deepEqual(zetaComplex({ re: 0, im: 0 }), { re: -0.5, im: 0 });
	assert.deepEqual(zetaComplex({ re: -2, im: 0 }), { re: 0, im: 0 }); // trivial zero
	assert.equal(zetaComplex({ re: 1, im: 0 }).re, Infinity); // pole
	const first = zetaComplex({ re: 0.5, im: 14.134725141734693 }); // first nontrivial zero
	assert.ok(Math.hypot(first.re, first.im) < 1e-9);
});
