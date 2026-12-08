import { test } from "node:test";
import assert from "node:assert/strict";
import {
	groupConditions,
	interpolateCurve,
	isOdeLine,
	parseOdeSpec,
	rewriteRhs,
	solveOde,
} from "../src/ode.ts";

const window = { xMin: -5, xMax: 5, steps: 2000, yLo: -1e6, yHi: 1e6 };

test("isOdeLine recognises the supported notations", () => {
	for (const s of ["y' = x", "y′=x", "dy/dx = x - y", "y'' = -y", "y″ = -y", "d^2y/dx^2 = -y", "d2y/dx2=-y"]) {
		assert.ok(isOdeLine(s), s);
	}
	for (const s of ["x^2", "y = x", "(1, 2)", "x = 3", "z^2"]) {
		assert.ok(!isOdeLine(s), s);
	}
});

test("parseOdeSpec splits equation and conditions", () => {
	assert.deepEqual(parseOdeSpec("y' = y(1 - y), y(0) = 0.1, y(0) = 2"), {
		order: 1,
		rhs: "y*(1 - y)",
		conditions: [
			{ deriv: 0, at: "0", value: "0.1" },
			{ deriv: 0, at: "0", value: "2" },
		],
	});
	assert.deepEqual(parseOdeSpec("y'' = -y - 0.2 y', y(0) = 1, y'(0) = 0"), {
		order: 2,
		rhs: "-y - 0.2 yp",
		conditions: [
			{ deriv: 0, at: "0", value: "1" },
			{ deriv: 1, at: "0", value: "0" },
		],
	});
	// Commas inside function calls are not separators.
	assert.equal(parseOdeSpec("y' = max(x, y), y(pi/2) = 1")?.rhs, "max(x, y)");
	assert.equal(parseOdeSpec("x^2"), null);
	assert.throws(() => parseOdeSpec("y' = x, 3"), /not an initial condition/);
});

test("rewriteRhs leaves function names alone", () => {
	assert.equal(rewriteRhs("exp(x) + max(y, 1)"), "exp(x) + max(y, 1)");
	assert.equal(rewriteRhs("x(1 - x) + dy/dx"), "x*(1 - x) + yp");
});

test("groupConditions pairs second-order conditions and rejects bad ones", () => {
	assert.deepEqual(
		groupConditions(2, [
			{ deriv: 0, at: 0, value: 1 },
			{ deriv: 1, at: 0, value: 2 },
		]),
		[{ x0: 0, y0: 1, yp0: 2 }]
	);
	assert.throws(() => groupConditions(2, [{ deriv: 0, at: 0, value: 1 }]), /needs both/);
	assert.throws(
		() =>
			groupConditions(2, [
				{ deriv: 0, at: 0, value: 1 },
				{ deriv: 1, at: 1, value: 0 },
			]),
		/same point/
	);
	assert.throws(() => groupConditions(1, [{ deriv: 1, at: 0, value: 1 }]), /first-order/);
});

test("first order: y' = y matches e^x in both directions", () => {
	const c = solveOde(1, (_x, y) => y, { x0: 0, y0: 1, yp0: NaN }, window);
	for (const x of [-4, -1, 0.5, 3, 5]) {
		const y = interpolateCurve(c, x);
		assert.ok(y !== null && Math.abs(y - Math.exp(x)) / Math.exp(x) < 1e-4, `x=${x}: ${y}`);
	}
	assert.ok(c.xs[0] <= -5 && c.xs[c.xs.length - 1] >= 5);
});

test("second order: y'' = -y with y(0)=0, y'(0)=1 is sin x", () => {
	const c = solveOde(2, (_x, y) => -y, { x0: 0, y0: 0, yp0: 1 }, window);
	let worst = 0;
	for (let i = 0; i < c.xs.length; i++) worst = Math.max(worst, Math.abs(c.ys[i] - Math.sin(c.xs[i])));
	assert.ok(worst < 1e-9, `max error ${worst}`);
});

test("blow-up stops instead of running off: y' = y^2, y(0) = 1 → 1/(1 - x)", () => {
	const c = solveOde(1, (_x, y) => y * y, { x0: 0, y0: 1, yp0: NaN }, { ...window, yLo: -100, yHi: 100 });
	const last = c.xs[c.xs.length - 1];
	assert.ok(last < 1, `stopped at x=${last}`);
	const y = interpolateCurve(c, 0.5);
	assert.ok(y !== null && Math.abs(y - 2) < 1e-6);
	// Backwards it is defined all the way: y(-5) = 1/6.
	assert.ok(Math.abs((interpolateCurve(c, -5) ?? NaN) - 1 / 6) < 1e-6);
});

test("initial point outside the window still reaches it", () => {
	const c = solveOde(1, () => 1, { x0: -20, y0: 0, yp0: NaN }, window);
	assert.ok(Math.abs((interpolateCurve(c, 0) ?? NaN) - 20) < 1e-9);
});

test("undefined right-hand side ends the curve", () => {
	const c = solveOde(1, (x) => (x > 1 ? NaN : 1), { x0: 0, y0: 0, yp0: NaN }, window);
	assert.ok(c.xs[c.xs.length - 1] <= 1.01);
});
