// Axis options: π ticks, logarithmic scales, equal aspect ratio, and the option lines
// (`aspect: equal`, `ticks: pi`, `log: y`, `xlabel: ...`) that switch them on.

const MINUS = "−";

export interface Tick {
	value: number;
	label: string;
	/** Minor ticks get a grid line but no label. */
	minor?: boolean;
}

function gcd(a: number, b: number): number {
	a = Math.abs(a);
	b = Math.abs(b);
	while (b) [a, b] = [b, a % b];
	return a;
}

/** "π", "−π/2", "3π/4", "2π" for the multiple n/d of π. */
export function formatPiMultiple(n: number, d: number): string {
	if (n === 0) return "0";
	const g = gcd(n, d);
	n /= g;
	d /= g;
	const sign = n < 0 ? MINUS : "";
	const a = Math.abs(n);
	const num = a === 1 ? "π" : `${a}π`;
	return d === 1 ? sign + num : `${sign}${num}/${d}`;
}

/** Ticks at multiples of π (or π/2, π/4, 2π, ...), about `target` of them, excluding 0. */
export function piTicks(min: number, max: number, target = 6): Tick[] {
	const span = (max - min) / Math.PI;
	// Step as a fraction p/q of π.
	const steps: Array<[number, number]> = [[1, 12], [1, 6], [1, 4], [1, 2], [1, 1], [2, 1], [5, 1], [10, 1], [20, 1], [50, 1], [100, 1]];
	let [p, q] = steps[steps.length - 1];
	for (const [sp, sq] of steps) {
		if (span / (sp / sq) <= target + 3) {
			[p, q] = [sp, sq];
			break;
		}
	}
	const out: Tick[] = [];
	const first = Math.ceil(((min / Math.PI) * q) / p);
	const last = Math.floor(((max / Math.PI) * q) / p);
	for (let k = first; k <= last; k++) {
		if (k === 0) continue;
		out.push({ value: (k * p * Math.PI) / q, label: formatPiMultiple(k * p, q) });
	}
	return out;
}

const SUPERSCRIPT: Record<string, string> = {
	"0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻",
};

/** 10^k as "0.01", "1000" for small exponents, otherwise "10⁻⁵", "10¹²". */
export function formatPow10(k: number): string {
	if (k >= -3 && k <= 4) return k < 0 ? (10 ** k).toFixed(-k) : String(10 ** k);
	return "10" + String(k).split("").map((c) => SUPERSCRIPT[c] ?? c).join("");
}

/** Decade ticks for a log axis over [min, max] (both > 0), with 2–9 as minor ticks on short ranges. */
export function logTicks(min: number, max: number): Tick[] {
	const k0 = Math.ceil(Math.log10(min) - 1e-9);
	const k1 = Math.floor(Math.log10(max) + 1e-9);
	const decades = k1 - k0;
	const every = Math.max(1, Math.ceil((decades + 1) / 8));
	const out: Tick[] = [];
	for (let k = Math.floor(Math.log10(min)); k <= k1; k++) {
		if (k >= k0 && (k - k0) % every === 0) out.push({ value: 10 ** k, label: formatPow10(k) });
		if (decades <= 6) {
			for (let m = 2; m <= 9; m++) {
				const v = m * 10 ** k;
				if (v > min && v < max) out.push({ value: v, label: "", minor: true });
			}
		}
	}
	return out;
}

/** Window for a log axis from sampled positive values: whole decades around them, at most 12. */
export function logRange(values: number[], fallback: [number, number]): [number, number] {
	const pos = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
	if (pos.length === 0) return fallback;
	// Ignore the extreme 1% on each side so a pole does not stretch the axis to 10³⁰⁰.
	const lo = pos[Math.floor(pos.length * 0.01)];
	const hi = pos[Math.min(pos.length - 1, Math.ceil(pos.length * 0.99))];
	let k0 = Math.floor(Math.log10(lo));
	let k1 = Math.ceil(Math.log10(hi));
	if (k1 <= k0) k1 = k0 + 1;
	if (k1 - k0 > 12) k0 = k1 - 12;
	return [10 ** k0, 10 ** k1];
}

export interface Window {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
}

/**
 * Plot height giving equal scales on both axes, clamped to [minH, maxH]. When the clamp bites,
 * the window is widened (never cropped) around its centre so the scales still match.
 */
export function fitEqualAspect(
	w: Window,
	plotWidth: number,
	minH: number,
	maxH: number,
	fixedHeight: number | null = null
): { window: Window; plotHeight: number } {
	const xSpan = w.xMax - w.xMin;
	const ySpan = w.yMax - w.yMin;
	const wanted = (plotWidth * ySpan) / xSpan;
	const h = fixedHeight ?? Math.max(minH, Math.min(maxH, wanted));
	const out = { ...w };
	if (h > wanted + 1e-9) {
		// Taller than needed: widen y.
		const half = (xSpan * h) / plotWidth / 2;
		const mid = (w.yMin + w.yMax) / 2;
		out.yMin = mid - half;
		out.yMax = mid + half;
	} else if (h < wanted - 1e-9) {
		// Shorter than needed: widen x.
		const half = (ySpan * plotWidth) / h / 2;
		const mid = (w.xMin + w.xMax) / 2;
		out.xMin = mid - half;
		out.xMax = mid + half;
	}
	return { window: out, plotHeight: Math.round(h) };
}

export interface AxisOptions {
	equalAspect: boolean;
	piX: boolean;
	piY: boolean;
	logX: boolean;
	logY: boolean;
	xLabel?: string;
	yLabel?: string;
	title?: string;
	/** `axes: off|x|y`: hide the x-axis and/or y-axis (line, arrow, ticks, numbers, name). */
	hideXAxis?: boolean;
	hideYAxis?: boolean;
	/** `grid: off`: hide the grid lines. */
	hideGrid?: boolean;
}

export function defaultAxisOptions(): AxisOptions {
	return { equalAspect: false, piX: false, piY: false, logX: false, logY: false };
}

/**
 * Applies an option line to `opts`. Returns true if the line was an axis option, false if it is
 * something else; throws for a recognised option with a bad value.
 */
export function parseAxisOption(line: string, opts: AxisOptions): boolean {
	const m = line.match(/^(aspect|ticks|xticks|yticks|log|scale|xlabel|ylabel|title|axes|axis|grid)\s*:\s*(.*)$/i);
	if (!m) return false;
	const key = m[1].toLowerCase();
	const value = m[2].trim();
	const v = value.toLowerCase();
	switch (key) {
		case "aspect":
			if (v === "equal" || v === "1") opts.equalAspect = true;
			else if (v === "auto") opts.equalAspect = false;
			else throw new Error("use aspect: equal");
			return true;
		case "ticks":
		case "xticks":
		case "yticks": {
			const pi = v === "pi" || v === "π";
			if (!pi && v !== "auto") throw new Error(`use ${key}: pi`);
			if (key !== "yticks") opts.piX = pi;
			if (key === "yticks") opts.piY = pi;
			return true;
		}
		case "log":
		case "scale": {
			const axes = v.replace(/^log\s*/, "").replace(/\s|,/g, "");
			if (!["x", "y", "xy", "yx", "both"].includes(axes)) throw new Error(`use ${key}: x, ${key}: y or ${key}: xy`);
			opts.logX = axes !== "y";
			opts.logY = axes !== "x";
			return true;
		}
		case "xlabel":
			opts.xLabel = value;
			return true;
		case "ylabel":
			opts.yLabel = value;
			return true;
		case "title":
			opts.title = value;
			return true;
		case "axes":
		case "axis": {
			const show: Record<string, [boolean, boolean]> = {
				on: [true, true], both: [true, true], xy: [true, true], yes: [true, true], true: [true, true],
				off: [false, false], none: [false, false], hide: [false, false], no: [false, false], false: [false, false],
				x: [true, false], y: [false, true],
			};
			const s = show[v];
			if (!s) throw new Error(`use ${key}: off, ${key}: x, ${key}: y or ${key}: on`);
			opts.hideXAxis = !s[0];
			opts.hideYAxis = !s[1];
			return true;
		}
		case "grid": {
			if (["off", "none", "hide", "no", "false"].includes(v)) opts.hideGrid = true;
			else if (["on", "yes", "true", "show"].includes(v)) opts.hideGrid = false;
			else throw new Error("use grid: off or grid: on");
			return true;
		}
	}
	return false;
}

/** Splits "text $math$ text" into alternating plain and math segments. `\$` is a literal dollar. */
export function splitMath(s: string): Array<{ math: boolean; text: string }> {
	const out: Array<{ math: boolean; text: string }> = [];
	let cur = "";
	let math = false;
	for (let i = 0; i < s.length; i++) {
		if (s[i] === "\\" && s[i + 1] === "$") {
			cur += "$";
			i++;
		} else if (s[i] === "$") {
			if (cur) out.push({ math, text: cur });
			cur = "";
			math = !math;
		} else cur += s[i];
	}
	// An unclosed $ is kept as plain text.
	if (cur || math) out.push({ math: false, text: math ? "$" + cur : cur });
	return out;
}

/** True if a label contains inline math ($...$). */
export function hasMath(s: string): boolean {
	return splitMath(s).some((p) => p.math);
}

const TEX_SYMBOLS: Record<string, string> = {
	alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η",
	theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π",
	rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
	Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
	infty: "∞", cdot: "·", times: "×", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠",
	approx: "≈", to: "→", rightarrow: "→", mapsto: "↦", int: "∫", sum: "Σ", prod: "Π", partial: "∂", nabla: "∇",
	sqrt: "√", in: "∈", ldots: "…", cdots: "⋯", circ: "∘", prime: "′", sin: "sin", cos: "cos", tan: "tan",
	ln: "ln", log: "log", exp: "exp", lim: "lim", max: "max", min: "min", quad: " ", ",": " ", ";": " ", " ": " ",
};
const SUB: Record<string, string> = {
	"0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
	"+": "₊", "-": "₋", n: "ₙ", i: "ᵢ", k: "ₖ", x: "ₓ",
};
const SUP: Record<string, string> = { ...SUPERSCRIPT, "+": "⁺", n: "ⁿ", i: "ⁱ", "′": "′" };

/**
 * Plain-text approximation of a label with inline TeX, for SVG/PNG export where MathJax output
 * cannot be embedded: `$f'(x) = \frac{1}{x^2}$` → `f'(x) = (1)/(x²)`.
 */
export function texToPlain(s: string): string {
	return splitMath(s)
		.map((p) => {
			if (!p.math) return p.text;
			let t = p.text;
			for (let i = 0; i < 3; i++) t = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1)/($2)");
			t = t.replace(/\\(?:left|right|mathrm|operatorname|mathbf|mathit|text)\b/g, "");
			t = t.replace(/\\([A-Za-z]+|[,; ])/g, (m, name: string) => TEX_SYMBOLS[name] ?? name);
			const script = (map: Record<string, string>) => (_m: string, body: string) => {
				const chars = body.split("");
				if (chars.every((c) => map[c])) return chars.map((c) => map[c]).join("");
				const mark = map === SUB ? "_" : "^";
				return body.length === 1 ? mark + body : `${mark}(${body})`;
			};
			t = t.replace(/\^\{([^{}]*)\}/g, script(SUP)).replace(/\^([^({])/g, script(SUP));
			t = t.replace(/_\{([^{}]*)\}/g, script(SUB)).replace(/_([^({])/g, script(SUB));
			// (1)/(x²) → 1/x² when both sides are single tokens.
			t = t.replace(/\(([^\s()+\-/]+)\)\/\(([^\s()+\-/]+)\)/g, "$1/$2");
			return t.replace(/[{}]/g, "");
		})
		.join("");
}

/** Rough visible width of a label in characters (TeX commands count as one glyph). */
export function visibleLength(s: string): number {
	return splitMath(s).reduce(
		(n, p) =>
			n +
			(p.math
				? p.text.replace(/\\[A-Za-z]+/g, "x").replace(/[{}^_\\ ]/g, "").length
				: p.text.length),
		0
	);
}
