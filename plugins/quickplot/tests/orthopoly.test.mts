import { test } from "node:test";
import assert from "node:assert/strict";
import { hermite, laguerre, legendre } from "../src/orthopoly.ts";

const close = (a: number, b: number, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test("laguerre matches closed forms", () => {
	for (const x of [-1.5, 0, 0.7, 3, 10]) {
		close(laguerre(0, x), 1);
		close(laguerre(2, x), (x * x - 4 * x + 2) / 2);
		close(laguerre(1, 3, x), 4 - x); // L_1^(α) = 1 + α − x
		close(laguerre(2, 1, x), (x * x - 6 * x + 6) / 2);
		// Hydrogen 3s: L_2^(1)(2r/3) has zeros at r = (9 ± 3√3)/2.
	}
	close(laguerre(2, 1, (2 * ((9 - 3 * Math.sqrt(3)) / 2)) / 3), 0, 1e-12);
	assert.throws(() => laguerre(1.5, 0, 1));
});

test("legendre matches closed forms and symmetries", () => {
	for (const x of [-1, -0.4, 0, 0.3, 0.9, 1]) {
		const s = Math.sqrt(1 - x * x);
		close(legendre(2, x), (3 * x * x - 1) / 2);
		close(legendre(3, 0, x), (5 * x ** 3 - 3 * x) / 2);
		close(legendre(1, 1, x), -s); // Condon–Shortley phase
		close(legendre(2, 1, x), -3 * x * s);
		close(legendre(2, 2, x), 3 * (1 - x * x));
		close(legendre(3, 2, x), 15 * x * (1 - x * x));
		close(legendre(2, -1, x), (x * s) / 2); // (−1)^1 (1!/3!) · (−3x s)
	}
	assert.equal(legendre(1, 2, 0.5), 0);
	assert.ok(Number.isNaN(legendre(2, 0, 1.5)));
	// Orthogonality ∫ P_2 P_4 = 0 and norm ∫ P_3² = 2/7 (midpoint rule).
	let a = 0, b = 0;
	const N = 20000;
	for (let i = 0; i < N; i++) {
		const x = -1 + (2 * (i + 0.5)) / N;
		a += (legendre(2, x) * legendre(4, x) * 2) / N;
		b += (legendre(3, x) ** 2 * 2) / N;
	}
	close(a, 0, 1e-6);
	close(b, 2 / 7, 1e-6);
});

test("hermite matches closed forms", () => {
	for (const x of [-2, 0, 0.5, 3]) {
		close(hermite(0, x), 1);
		close(hermite(3, x), 8 * x ** 3 - 12 * x);
		close(hermite(4, x), 16 * x ** 4 - 48 * x * x + 12);
	}
});
