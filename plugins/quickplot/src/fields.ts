// Planar vector fields and phase portraits of autonomous systems x' = P(x, y), y' = Q(x, y).
// Pure functions so they can be unit-tested without a DOM.

export type PlaneField = (x: number, y: number) => [number, number];

export interface PlaneBox {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
}

/**
 * Recognises `x' = P, y' = Q, (x0, y0), ...` (also `dx/dt = P, dy/dt = Q`).
 * Returns the two right-hand sides and the remaining parts (starting points), or null.
 */
export function parsePhaseSystem(parts: string[]): { p: string; q: string; rest: string[] } | null {
	if (parts.length < 2) return null;
	const xm = parts[0].match(/^(?:x\s*(?:'|′)|dx\s*\/\s*dt)\s*=\s*(.+)$/i);
	const ym = parts[1].match(/^(?:y\s*(?:'|′)|dy\s*\/\s*dt)\s*=\s*(.+)$/i);
	if (!xm || !ym) return null;
	return { p: xm[1].trim(), q: ym[1].trim(), rest: parts.slice(2) };
}

/** True if the line starts a planar system (`x' = ...` or `dx/dt = ...`). */
export function isPhaseLine(body: string): boolean {
	return /^(?:x\s*(?:'|′)|dx\s*\/\s*dt)\s*=/i.test(body.trim());
}

/**
 * Traces the orbit through (x0, y0) forwards (dir = 1) or backwards (dir = -1) in time.
 * The curve is parametrised by arc length (each step moves `ds` along the field direction, RK4),
 * so fast and slow regions are drawn equally smoothly. Stops when the orbit leaves `box`
 * (enlarged by half its size), reaches an equilibrium, closes up, or after `maxSteps`.
 * The scale factors make "arc length" uniform on screen when the axes have different units.
 */
export function traceOrbit(
	field: PlaneField,
	x0: number,
	y0: number,
	dir: 1 | -1,
	box: PlaneBox,
	ds: number,
	maxSteps = 6000
): Array<[number, number]> {
	const sx = 1 / (box.xMax - box.xMin);
	const sy = 1 / (box.yMax - box.yMin);
	// Unit direction in screen-normalised coordinates, mapped back to the plane.
	const unit = (x: number, y: number): [number, number] | null => {
		const [p, q] = field(x, y);
		if (!Number.isFinite(p) || !Number.isFinite(q)) return null;
		const len = Math.hypot(p * sx, q * sy);
		if (len < 1e-12) return null;
		return [(dir * p) / len, (dir * q) / len];
	};
	const pts: Array<[number, number]> = [[x0, y0]];
	const padX = (box.xMax - box.xMin) / 2;
	const padY = (box.yMax - box.yMin) / 2;
	let x = x0;
	let y = y0;
	for (let i = 0; i < maxSteps; i++) {
		const k1 = unit(x, y);
		if (!k1) break;
		const k2 = unit(x + (ds / 2) * k1[0], y + (ds / 2) * k1[1]);
		if (!k2) break;
		const k3 = unit(x + (ds / 2) * k2[0], y + (ds / 2) * k2[1]);
		if (!k3) break;
		const k4 = unit(x + ds * k3[0], y + ds * k3[1]);
		if (!k4) break;
		const nx = x + (ds / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
		const ny = y + (ds / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
		// Direction reversed within one step: we overshot an equilibrium.
		if (k1[0] * k4[0] * sx * sx + k1[1] * k4[1] * sy * sy < 0) break;
		x = nx;
		y = ny;
		pts.push([x, y]);
		if (x < box.xMin - padX || x > box.xMax + padX || y < box.yMin - padY || y > box.yMax + padY) break;
		// Closed orbit: back near the start after going some distance.
		if (i > 20 && Math.hypot((x - x0) * sx, (y - y0) * sy) < ds * 0.75) {
			pts.push([x0, y0]);
			break;
		}
	}
	return pts;
}

export interface Arrow {
	/** Tail and head in plane coordinates. */
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

/**
 * Arrows of a vector field on a cols × rows grid of cell centres. With `unit`, every arrow has
 * the same length; otherwise lengths are proportional to |F| (the longest fills `fill` of a cell).
 * Lengths are measured on screen, so arrows look right when the axes have different scales.
 */
export function fieldArrows(
	field: PlaneField,
	box: PlaneBox,
	cols: number,
	rows: number,
	unit: boolean,
	fill = 0.8
): Arrow[] {
	const cw = (box.xMax - box.xMin) / cols;
	const ch = (box.yMax - box.yMin) / rows;
	const samples: Array<{ x: number; y: number; u: number; v: number; len: number }> = [];
	let maxLen = 0;
	for (let i = 0; i < cols; i++) {
		for (let j = 0; j < rows; j++) {
			const x = box.xMin + (i + 0.5) * cw;
			const y = box.yMin + (j + 0.5) * ch;
			const [p, q] = field(x, y);
			if (!Number.isFinite(p) || !Number.isFinite(q)) continue;
			// In cell units.
			const u = p / cw;
			const v = q / ch;
			const len = Math.hypot(u, v);
			samples.push({ x, y, u, v, len });
			if (len > maxLen) maxLen = len;
		}
	}
	const arrows: Arrow[] = [];
	if (maxLen === 0) return arrows;
	for (const s of samples) {
		if (s.len === 0) continue;
		const target = unit ? fill : (fill * s.len) / maxLen;
		if (target < 0.04) continue; // too short to see
		const f = target / s.len;
		const dx = s.u * f * cw;
		const dy = s.v * f * ch;
		arrows.push({ x0: s.x - dx / 2, y0: s.y - dy / 2, x1: s.x + dx / 2, y1: s.y + dy / 2 });
	}
	return arrows;
}
