// Classical orthogonal polynomials for plot expressions: associated Laguerre,
// associated Legendre and Hermite. All use three-term recurrences, which are
// fast (a heatmap calls them ~10^5 times) and stable for the degrees used in
// plots. Kept free of Obsidian and mathjs so they can be unit-tested directly.

function degree(n: unknown, name: string): number {
	if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
		throw new Error(`${name}: the degree must be a whole number ≥ 0, got ${String(n)}`);
	}
	return n;
}

function real(x: unknown, name: string): number {
	if (typeof x !== "number") throw new Error(`${name} expects real numbers`);
	return x;
}

/**
 * Generalized Laguerre polynomial L_k^(α)(x), with L_k^(0) the ordinary one.
 * Recurrence: (j+1) L_{j+1} = (2j + 1 + α − x) L_j − (j + α) L_{j−1}.
 */
export function laguerre(k: unknown, alphaOrX: unknown, maybeX?: unknown): number {
	const n = degree(k, "laguerre");
	const alpha = maybeX === undefined ? 0 : real(alphaOrX, "laguerre");
	const x = real(maybeX === undefined ? alphaOrX : maybeX, "laguerre");
	if (n === 0) return 1;
	let prev = 1;
	let cur = 1 + alpha - x;
	for (let j = 1; j < n; j++) {
		const next = ((2 * j + 1 + alpha - x) * cur - (j + alpha) * prev) / (j + 1);
		prev = cur;
		cur = next;
	}
	return cur;
}

/**
 * Associated Legendre function P_l^m(x) on [−1, 1], with the Condon–Shortley phase
 * (−1)^m, as in most physics texts; P_l^0 = P_l. Negative m uses
 * P_l^{−m} = (−1)^m (l−m)!/(l+m)! P_l^m. Zero when |m| > l, NaN outside [−1, 1].
 */
export function legendre(l: unknown, mOrX: unknown, maybeX?: unknown): number {
	const deg = degree(l, "legendre");
	const mRaw = maybeX === undefined ? 0 : real(mOrX, "legendre");
	const x = real(maybeX === undefined ? mOrX : maybeX, "legendre");
	if (!Number.isInteger(mRaw)) throw new Error("legendre: the order m must be a whole number");
	if (Math.abs(x) > 1) return NaN;
	const m = Math.abs(mRaw);
	if (m > deg) return 0;
	// P_m^m = (−1)^m (2m − 1)!! (1 − x²)^{m/2}
	let pmm = 1;
	const s = Math.sqrt((1 - x) * (1 + x));
	for (let i = 1; i <= m; i++) pmm *= -(2 * i - 1) * s;
	let value = pmm;
	if (deg > m) {
		// P_{m+1}^m = x (2m + 1) P_m^m, then (j − m + 1) P_{j+1}^m = (2j + 1) x P_j^m − (j + m) P_{j−1}^m.
		let prev = pmm;
		let cur = x * (2 * m + 1) * pmm;
		for (let j = m + 1; j < deg; j++) {
			const next = ((2 * j + 1) * x * cur - (j + m) * prev) / (j - m + 1);
			prev = cur;
			cur = next;
		}
		value = cur;
	}
	if (mRaw < 0) {
		let ratio = 1; // (l − m)! / (l + m)!
		for (let i = deg - m + 1; i <= deg + m; i++) ratio /= i;
		value *= (m % 2 === 0 ? 1 : -1) * ratio;
	}
	return value;
}

/** Physicists' Hermite polynomial H_n(x): H_{j+1} = 2x H_j − 2j H_{j−1}. */
export function hermite(n: unknown, x: unknown): number {
	const deg = degree(n, "hermite");
	const t = real(x, "hermite");
	if (deg === 0) return 1;
	let prev = 1;
	let cur = 2 * t;
	for (let j = 1; j < deg; j++) {
		const next = 2 * t * cur - 2 * j * prev;
		prev = cur;
		cur = next;
	}
	return cur;
}
