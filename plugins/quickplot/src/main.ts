import {
	App,
	MarkdownPostProcessorContext,
	Plugin,
	PluginSettingTab,
	Setting,
} from "obsidian";
import { compile, complex, EvalFunction } from "mathjs";
import {
	COMPLEX_STYLES,
	ComplexStyle,
	domainColor,
	equalAspectPlotHeight,
	formatComplex,
	formatImaginaryTick,
	toComplexParts,
	usesComplexVariable,
	zetaComplex,
} from "./complex";

/**
 * Replacement for mathjs' zeta, passed in through the evaluation scope.
 * mathjs' own zeta takes ~1 ms per complex call (~0.3 ms real), which would
 * make a domain coloring take minutes; this one takes a few microseconds.
 */
function fastZeta(arg: unknown): unknown {
	const s = toComplexParts(arg);
	if (!s) throw new Error("zeta expects a number or a complex number");
	const w = zetaComplex(s);
	// Zeta is real on the real axis; drop rounding noise in the imaginary part.
	if (typeof arg === "number") return w.re;
	return complex(w.re, w.im);
}

/** Functions that override mathjs built-ins wherever plot expressions are evaluated. */
const SCOPE_OVERRIDES = { zeta: fastZeta };

type LineStyle = "solid" | "dashed" | "dotted" | "dashdot";
type ThemeMode = "auto" | "dark" | "light";

interface QuickPlotSettings {
	codeBlockLanguage: string;
	themeMode: ThemeMode;
	defaultLineStyle: LineStyle;
	strokeWidth: number;
	autoExpandAxes: boolean;
	defaultXMin: number;
	defaultXMax: number;
	defaultYMin: number;
	defaultYMax: number;
	darkPalette: string[];
	lightPalette: string[];
	showLegend: boolean;
	showHoverCoords: boolean;
	logIsBase10: boolean;
	maxWidthPx: number;
	complexStyle: ComplexStyle;
	complexQuality: number;
}

const DEFAULT_SETTINGS: QuickPlotSettings = {
	codeBlockLanguage: "plot",
	themeMode: "auto",
	defaultLineStyle: "solid",
	strokeWidth: 2.6,
	autoExpandAxes: true,
	defaultXMin: -15,
	defaultXMax: 15,
	defaultYMin: -5,
	defaultYMax: 5,
	darkPalette: [
		"#ff5a65",
		"#22d3ee",
		"#c084fc",
		"#34d399",
		"#fbbf24",
		"#f472b6",
	],
	lightPalette: [
		"#cc0011",
		"#0284c7",
		"#7c3aed",
		"#059669",
		"#d97706",
		"#db2777",
	],
	showLegend: false,
	showHoverCoords: true,
	logIsBase10: false,
	maxWidthPx: 0,
	complexStyle: "bands",
	complexQuality: 0.5,
};

const NAMED_COLORS_DARK: Record<string, string> = {
	red: "#ff5a65",
	cyan: "#22d3ee",
	purple: "#c084fc",
	violet: "#c084fc",
	blue: "#60a5fa",
	green: "#34d399",
	orange: "#fb923c",
	amber: "#fbbf24",
	yellow: "#facc15",
	pink: "#f472b6",
	teal: "#2dd4bf",
	white: "#e2e8f0",
	gray: "#94a3b8",
	grey: "#94a3b8",
};

const NAMED_COLORS_LIGHT: Record<string, string> = {
	red: "#cc0011",
	cyan: "#0284c7",
	purple: "#7c3aed",
	violet: "#7c3aed",
	blue: "#1d4ed8",
	green: "#059669",
	orange: "#d97706",
	amber: "#d97706",
	yellow: "#ca8a04",
	pink: "#db2777",
	teal: "#0d9488",
	black: "#111827",
	gray: "#6b7280",
	grey: "#6b7280",
};

const LINE_STYLES: Set<string> = new Set(["solid", "dashed", "dotted", "dashdot"]);

interface AxisBounds {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
}

interface ParsedItem {
	kind: "function" | "point" | "vline" | "area" | "parametric" | "complex";
	complexStyle?: ComplexStyle;
	rawLabel: string;
	color: string;
	lineStyle: LineStyle;
	explicitColor?: string;
	colorIndex: number;
	label?: string;
	labelAtX?: number;
	fn?: EvalFunction;
	fn2?: EvalFunction;
	areaRange?: [number, number];
	point?: { x: number; y: number };
	vlineX?: number;
	paramX?: EvalFunction;
	paramY?: EvalFunction;
	paramRange?: [number, number];
}

interface LabelCandidate {
	x: number;
	y: number;
	anchor: "start" | "middle" | "end";
}

interface LabelBox {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

const SVG_WIDTH = 1000;
const PLOT_LEFT = 36;
const PLOT_RIGHT = 956;
const PLOT_TOP = 16;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;

/** Vertical geometry of one graph. Real plots use the fixed default; complex plots use equal axis scales. */
interface Layout {
	svgHeight: number;
	plotBottom: number;
	plotHeight: number;
	/** Label the y-axis even in the default window (set by the `height:` option). */
	forceYTicks?: boolean;
}

const DEFAULT_LAYOUT: Layout = { svgHeight: 320, plotBottom: 310, plotHeight: 310 - PLOT_TOP };
const LAYOUT_BOTTOM_MARGIN = 10;
const COMPLEX_MIN_PLOT_HEIGHT = 160;
const COMPLEX_MAX_PLOT_HEIGHT = PLOT_WIDTH;
const COMPLEX_DEFAULT_BOUNDS: AxisBounds = { xMin: -3, xMax: 3, yMin: -2, yMax: 2 };
const COMPLEX_CACHE_LIMIT = 24;
/** Limits for the per-block `height:` option, in SVG units (the graph is 1000 units wide). */
const MIN_GRAPH_HEIGHT = 120;
const MAX_GRAPH_HEIGHT = 2000;

function layoutForPlotHeight(plotHeight: number): Layout {
	const plotBottom = PLOT_TOP + plotHeight;
	return { svgHeight: plotBottom + LAYOUT_BOTTOM_MARGIN, plotBottom, plotHeight };
}

const TIKZ_FONT_FAMILY =
	'"Latin Modern Roman", "CMU Serif", "KaTeX_Main", "Times New Roman", Times, serif';

export default class QuickPlotPlugin extends Plugin {
	settings: QuickPlotSettings = { ...DEFAULT_SETTINGS };
	private activeRenderers: Set<() => void> = new Set();

	async onload() {
		await this.loadSettings();

		this.registerMarkdownCodeBlockProcessor(
			this.settings.codeBlockLanguage.trim() || "plot",
			(source: string, el: HTMLElement, _ctx: MarkdownPostProcessorContext) => {
				this.renderGraphBlock(source, el);
				const render = () => {
					if (!el.isConnected) {
						this.activeRenderers.delete(render);
						return;
					}
					this.renderGraphBlock(source, el);
				};
				this.activeRenderers.add(render);
			}
		);

		this.registerEvent(
			this.app.workspace.on("css-change", () => {
				this.refreshAllGraphs();
			})
		);

		this.addSettingTab(new QuickPlotSettingTab(this.app, this));
	}

	refreshAllGraphs() {
		for (const render of Array.from(this.activeRenderers)) {
			render();
		}
	}

	async loadSettings() {
		const loaded = (await this.loadData()) as Partial<QuickPlotSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.refreshAllGraphs();
	}

	private isDarkTheme(): boolean {
		if (this.settings.themeMode === "dark") return true;
		if (this.settings.themeMode === "light") return false;
		return document.body.classList.contains("theme-dark");
	}

	private resolveColor(explicitToken: string | undefined, index: number, isDark: boolean): string {
		const palette = isDark ? this.settings.darkPalette : this.settings.lightPalette;
		const namedMap = isDark ? NAMED_COLORS_DARK : NAMED_COLORS_LIGHT;

		if (explicitToken) {
			const lower = explicitToken.toLowerCase();
			if (namedMap[lower]) return namedMap[lower];
			return explicitToken;
		}
		return palette[index % palette.length] || (isDark ? "#ff5a65" : "#cc0011");
	}

	private renderGraphBlock(source: string, container: HTMLElement) {
		container.empty();
		try {
			const isDark = this.isDarkTheme();

			const wrapper = container.createDiv({ cls: "qp-wrapper" });
			if (this.settings.maxWidthPx > 0) {
				wrapper.setCssProps({
					"--qp-max-width": `${this.settings.maxWidthPx}px`,
				});
			}

			const lines = source
				.split("\n")
				.map((l) => l.trim())
				.filter((l) => l.length > 0 && !l.startsWith("//") && !l.startsWith("#"));

			const items: ParsedItem[] = [];
			const errors: string[] = [];
			let manualBounds: AxisBounds | null = null;
			let manualHeight: number | null = null;

			lines.forEach((line, idx) => {
				const heightMatch = line.match(/^height\s*:\s*(.+?)\s*(?:px)?$/i);
				if (heightMatch) {
					const h = Number(heightMatch[1]);
					if (Number.isFinite(h) && h >= MIN_GRAPH_HEIGHT && h <= MAX_GRAPH_HEIGHT) {
						manualHeight = Math.round(h);
					} else {
						errors.push(
							`Line ${idx + 1} ("${line}"): height must be a number between ${MIN_GRAPH_HEIGHT} and ${MAX_GRAPH_HEIGHT}`
						);
					}
					return;
				}


				const rangeMatch = line.match(
					/^range\s*:\s*\[\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^\]]+)\s*\]$/i
				);
				if (rangeMatch) {
					const vals = rangeMatch.slice(1, 5).map((v) => Number(v.trim()));
					if (vals.every((n) => Number.isFinite(n)) && vals[0] < vals[1] && vals[2] < vals[3]) {
						manualBounds = { xMin: vals[0], xMax: vals[1], yMin: vals[2], yMax: vals[3] };
						return;
					}
				}

				try {
					items.push(this.parseLine(line, idx, isDark));
				} catch (err) {
					errors.push(`Line ${idx + 1} ("${line}"): ${(err as Error).message}`);
				}
			});

			// Complex mode: the first f(z) line is drawn as a domain-colored image.
			// Further f(z) lines are reported instead of being silently dropped.
			const complexItems = items.filter((it) => it.kind === "complex");
			const complexItem = complexItems[0] ?? null;
			for (const extra of complexItems.slice(1)) {
				errors.push(
					`"${extra.rawLabel}": only one complex function f(z) can be drawn per block; use a separate block.`
				);
			}
			const drawnItems = complexItem
				? items.filter((it) => it.kind !== "complex" || it === complexItem)
				: items;

			let bounds: AxisBounds;
			let layout: Layout;
			const fixedHeight: number | null = manualHeight;
			if (complexItem && fixedHeight !== null) {
				layout = layoutForPlotHeight(fixedHeight - PLOT_TOP - LAYOUT_BOTTOM_MARGIN);
				if (manualBounds) {
					// Both given: the user's range wins, axis scales may differ.
					bounds = manualBounds;
				} else {
					// Only height given: keep equal scales by growing the imaginary range around 0.
					const xSpan = COMPLEX_DEFAULT_BOUNDS.xMax - COMPLEX_DEFAULT_BOUNDS.xMin;
					const halfY = (xSpan * layout.plotHeight) / PLOT_WIDTH / 2;
					bounds = { ...COMPLEX_DEFAULT_BOUNDS, yMin: -halfY, yMax: halfY };
				}
			} else if (complexItem) {
				bounds = manualBounds ?? { ...COMPLEX_DEFAULT_BOUNDS };
				layout = layoutForPlotHeight(
					equalAspectPlotHeight(
						PLOT_WIDTH,
						bounds.xMax - bounds.xMin,
						bounds.yMax - bounds.yMin,
						COMPLEX_MIN_PLOT_HEIGHT,
						COMPLEX_MAX_PLOT_HEIGHT
					)
				);
			} else {
				bounds = manualBounds ?? this.computeAxisBounds(items);
				layout =
					fixedHeight !== null
						? {
								...layoutForPlotHeight(fixedHeight - PLOT_TOP - LAYOUT_BOTTOM_MARGIN),
								forceYTicks: true,
							}
						: DEFAULT_LAYOUT;
			}

			const svg = this.buildSvgElement(drawnItems, bounds, isDark, layout, complexItem);
			wrapper.appendChild(svg);

			const toolbar = wrapper.createDiv({ cls: "qp-toolbar" });
			let coordBadge: HTMLSpanElement | null = null;
			if (this.settings.showHoverCoords) {
				coordBadge = toolbar.createSpan({ cls: "qp-coords", text: "(0.00, 0.00)" });
			}

			// const copyBtn = toolbar.createEl("button", {
			// 	cls: "qp-copy-btn",
			// 	text: "Copy SVG",
			// });
			// copyBtn.addEventListener("click", async () => {
			// 	const serializer = new XMLSerializer();
			// 	const svgString = serializer.serializeToString(svg);
			// 	await navigator.clipboard.writeText(svgString);
			// 	new Notice("SVG copied to clipboard");
			// });

			if (coordBadge) {
				const badge = coordBadge;
				svg.addEventListener("mousemove", (e: MouseEvent) => {
					const rect = svg.getBoundingClientRect();
					if (rect.width === 0 || rect.height === 0) return;
					const svgX = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
					const svgY = ((e.clientY - rect.top) / rect.height) * layout.svgHeight;
					const mathX =
						bounds.xMin + ((svgX - PLOT_LEFT) / PLOT_WIDTH) * (bounds.xMax - bounds.xMin);
					const mathY =
						bounds.yMax - ((svgY - PLOT_TOP) / layout.plotHeight) * (bounds.yMax - bounds.yMin);
					if (complexItem?.fn) {
						const w = this.safeEvalComplex(complexItem.fn, mathX, mathY);
						const wText = w ? formatComplex(w.re, w.im) : "undefined";
						badge.setText(`z = ${formatComplex(mathX, mathY)}   f(z) = ${wText}`);
					} else {
						badge.setText(`(${mathX.toFixed(2)}, ${mathY.toFixed(2)})`);
					}
				});
			}

			if (this.settings.showLegend && drawnItems.length > 0) {
				const legend = wrapper.createDiv({ cls: "qp-legend" });
				for (const item of drawnItems) {
					const entry = legend.createSpan({ cls: "qp-legend-item" });
					const swatchCls =
						item.kind === "area"
							? "qp-legend-swatch is-area"
							: item.kind === "complex"
								? "qp-legend-swatch is-complex"
								: "qp-legend-swatch";
					const swatch = entry.createSpan({ cls: swatchCls });
					swatch.setCssProps({
						"--qp-swatch-color": item.color,
					});
					entry.createSpan({ text: item.label || item.rawLabel });
				}
			}

			if (errors.length > 0) {
				const errBox = wrapper.createDiv({ cls: "qp-error" });
				errBox.setText(errors.join("\n"));
			}
		} catch (fatal) {
			const errBox = container.createDiv({ cls: "qp-error" });
			errBox.setText(`QuickPlot render error: ${(fatal as Error).message}`);
			console.error("[QuickPlot]", fatal);
		}
	}

	private parseLine(line: string, index: number, isDark: boolean): ParsedItem {
		const match = line.match(/^(.*?)(?:\s*\[([^\]]+)\])?\s*$/);
		const rawBody = (match?.[1] ?? line).trim();
		let bracketContent = match?.[2] ?? "";

		let explicitColor: string | undefined = undefined;
		let lineStyle: LineStyle = this.settings.defaultLineStyle;
		let paramRange: [number, number] = [0, 2 * Math.PI];
		let label: string | undefined = undefined;
		let autoLabelRequested = false;
		let labelAtX: number | undefined = undefined;
		let complexStyle: ComplexStyle = this.settings.complexStyle;

		if (bracketContent) {
			const quoteMatch = bracketContent.match(/(['"])(.*?)\1/);
			if (quoteMatch) {
				label = quoteMatch[2];
				bracketContent = bracketContent.replace(quoteMatch[0], "");
			}

			const tokens = bracketContent
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean);

			for (const token of tokens) {
				const lower = token.toLowerCase();
				const tRangeMatch = lower.match(/^t\s*:\s*(.+)\.\.(.+)$/);
				const atMatch = lower.match(/^at\s*:\s*(.+)$/);

				if (tRangeMatch) {
					const t0 = Number(compile(this.normalizeExpression(tRangeMatch[1])).evaluate());
					const t1 = Number(compile(this.normalizeExpression(tRangeMatch[2])).evaluate());
					if (Number.isFinite(t0) && Number.isFinite(t1) && t0 < t1) {
						paramRange = [t0, t1];
					}
				} else if (atMatch) {
					const ax = Number(compile(this.normalizeExpression(atMatch[1])).evaluate());
					if (Number.isFinite(ax)) {
						labelAtX = ax;
						autoLabelRequested = true;
					}
				} else if (lower === "label") {
					autoLabelRequested = true;
				} else if (LINE_STYLES.has(lower)) {
					lineStyle = lower as LineStyle;
				} else if (COMPLEX_STYLES.has(lower)) {
					complexStyle = lower as ComplexStyle;
				} else if (
					NAMED_COLORS_DARK[lower] ||
					NAMED_COLORS_LIGHT[lower] ||
					/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(token) ||
					lower.startsWith("rgb") ||
					lower.startsWith("hsl")
				) {
					explicitColor = token;
				}
			}
		}

		if (label === undefined && autoLabelRequested) {
			label = rawBody;
		}

		const color = this.resolveColor(explicitColor, index, isDark);

		const areaMatch = rawBody.match(/^area\s*\((.+)\)$/i);
		if (areaMatch) {
			const args = this.splitTopLevelArgs(areaMatch[1]);
			if (args.length === 3) {
				const fn = compile(this.normalizeExpression(args[0]));
				const a = Number(compile(this.normalizeExpression(args[1])).evaluate());
				const b = Number(compile(this.normalizeExpression(args[2])).evaluate());
				if (!Number.isFinite(a) || !Number.isFinite(b)) {
					throw new Error("Invalid integration bounds in area()");
				}
				return {
					kind: "area",
					rawLabel: rawBody,
					color,
					lineStyle,
					explicitColor,
					colorIndex: index,
					label,
					labelAtX,
					fn,
					areaRange: [Math.min(a, b), Math.max(a, b)],
				};
			} else if (args.length === 4) {
				const fn = compile(this.normalizeExpression(args[0]));
				const fn2 = compile(this.normalizeExpression(args[1]));
				const a = Number(compile(this.normalizeExpression(args[2])).evaluate());
				const b = Number(compile(this.normalizeExpression(args[3])).evaluate());
				if (!Number.isFinite(a) || !Number.isFinite(b)) {
					throw new Error("Invalid bounds in area(f, g, a, b)");
				}
				return {
					kind: "area",
					rawLabel: rawBody,
					color,
					lineStyle,
					explicitColor,
					colorIndex: index,
					label,
					labelAtX,
					fn,
					fn2,
					areaRange: [Math.min(a, b), Math.max(a, b)],
				};
			} else {
				throw new Error("Use area(f(x), a, b) or area(f(x), g(x), a, b)");
			}
		}

		const pairMatch = rawBody.match(/^\((.+)\)$/);
		if (pairMatch) {
			const args = this.splitTopLevelArgs(pairMatch[1]);
			if (args.length === 2) {
				const hasParamT = /(?:^|[^a-zA-Z])t(?![a-zA-Z])/.test(args[0]) || /(?:^|[^a-zA-Z])t(?![a-zA-Z])/.test(args[1]);
				if (hasParamT) {
					const paramX = compile(this.normalizeExpression(args[0]));
					const paramY = compile(this.normalizeExpression(args[1]));
					paramX.evaluate({ t: paramRange[0] });
					paramY.evaluate({ t: paramRange[0] });
					return {
						kind: "parametric",
						rawLabel: rawBody,
						color,
						lineStyle,
						explicitColor,
						colorIndex: index,
						label,
						labelAtX,
						paramX,
						paramY,
						paramRange,
					};
				} else {
					const px = Number(compile(this.normalizeExpression(args[0])).evaluate());
					const py = Number(compile(this.normalizeExpression(args[1])).evaluate());
					if (!Number.isFinite(px) || !Number.isFinite(py)) {
						throw new Error("Invalid point coordinates");
					}
					return {
						kind: "point",
						rawLabel: rawBody,
						color,
						lineStyle,
						explicitColor,
						colorIndex: index,
						label,
						labelAtX,
						point: { x: px, y: py },
					};
				}
			}
		}

		const vlineMatch = rawBody.match(/^x\s*=\s*(.+)$/i);
		if (vlineMatch) {
			const vx = Number(compile(this.normalizeExpression(vlineMatch[1])).evaluate());
			if (!Number.isFinite(vx)) {
				throw new Error("Invalid vertical line value");
			}
			return {
				kind: "vline",
				rawLabel: rawBody,
				color,
				lineStyle,
				explicitColor,
				colorIndex: index,
				label,
				labelAtX,
				vlineX: vx,
			};
		}

		const cleanedExpr = rawBody.replace(/^(?:[yw]|[a-zA-Z]\s*\(\s*[xz]\s*\))\s*=\s*/, "");
		const normalized = this.normalizeExpression(cleanedExpr);
		const compiled = compile(normalized);

		if (usesComplexVariable(normalized)) {
			// Probe once so typos and unknown symbols surface as line errors.
			// A pole at the probe point is fine; only thrown errors matter.
			compiled.evaluate({ ...SCOPE_OVERRIDES, z: complex(0.37, 0.61) });
			return {
				kind: "complex",
				rawLabel: rawBody,
				color,
				lineStyle,
				explicitColor,
				colorIndex: index,
				label,
				labelAtX,
				fn: compiled,
				complexStyle,
			};
		}

		compiled.evaluate({ ...SCOPE_OVERRIDES, x: 1 });

		return {
			kind: "function",
			rawLabel: rawBody,
			color,
			lineStyle,
			explicitColor,
			colorIndex: index,
			label,
			labelAtX,
			fn: compiled,
		};
	}

	private splitTopLevelArgs(str: string): string[] {
		const args: string[] = [];
		let depth = 0;
		let current = "";
		for (let i = 0; i < str.length; i++) {
			const ch = str[i];
			if (ch === "(") depth++;
			else if (ch === ")") depth--;

			if (ch === "," && depth === 0) {
				args.push(current.trim());
				current = "";
			} else {
				current += ch;
			}
		}
		if (current.trim().length > 0) {
			args.push(current.trim());
		}
		return args;
	}

	private normalizeExpression(expr: string): string {
		let s = expr.trim();
		s = s.replace(/\|([^|]+)\|/g, "abs($1)");
		s = s.replace(
			/\b(sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|ln|log)\^(\d+)\s*\(([^)]+)\)/gi,
			"($1($3))^$2"
		);
		s = s.replace(
			/\b(sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|sqrt|abs|ln|log|exp)([xtz])\b/gi,
			"$1($2)"
		);
		if (this.settings.logIsBase10) {
			s = s.replace(/\blog\s*\(/gi, "log10(");
		}
		s = s.replace(/\bln\s*\(/gi, "log(");
		s = s.replace(/(\d)([a-zA-Z(])/g, "$1*$2");
		s = s.replace(/\)([a-zA-Z0-9(])/g, ")*$1");
		return s;
	}

	private computeAxisBounds(items: ParsedItem[]): AxisBounds {
		let xMin = this.settings.defaultXMin;
		let xMax = this.settings.defaultXMax;
		let yMin = this.settings.defaultYMin;
		let yMax = this.settings.defaultYMax;

		if (!this.settings.autoExpandAxes || items.length === 0) {
			return { xMin, xMax, yMin, yMax };
		}

		const interestX: number[] = [];
		const interestY: number[] = [];

		for (const item of items) {
			if (item.kind === "point" && item.point) {
				interestX.push(item.point.x);
				interestY.push(item.point.y);
			} else if (item.kind === "vline" && item.vlineX !== undefined) {
				if (Math.abs(item.vlineX) <= 100) {
					interestX.push(item.vlineX);
				}
			} else if (item.kind === "area" && item.fn && item.areaRange) {
				const [a, b] = item.areaRange;
				interestX.push(a, b);
				const steps = 120;
				for (let i = 0; i <= steps; i++) {
					const x = a + ((b - a) * i) / steps;
					const y1 = this.safeEval(item.fn, { x });
					if (y1 !== null && Math.abs(y1) <= 100) interestY.push(y1);
					if (item.fn2) {
						const y2 = this.safeEval(item.fn2, { x });
						if (y2 !== null && Math.abs(y2) <= 100) interestY.push(y2);
					}
				}
			} else if (item.kind === "parametric" && item.paramX && item.paramY && item.paramRange) {
				const [t0, t1] = item.paramRange;
				const steps = 300;
				for (let i = 0; i <= steps; i++) {
					const t = t0 + ((t1 - t0) * i) / steps;
					const px = this.safeEval(item.paramX, { t });
					const py = this.safeEval(item.paramY, { t });
					if (px !== null && py !== null && Math.abs(px) <= 100 && Math.abs(py) <= 100) {
						interestX.push(px);
						interestY.push(py);
					}
				}
			} else if (item.kind === "function" && item.fn) {
				const scanMin = -60;
				const scanMax = 60;
				const step = 0.05;
				const n = Math.floor((scanMax - scanMin) / step);

				const extrema: Array<{ x: number; y: number }> = [];
				let yPrev2: number | null = null;
				let yPrev1: number | null = null;
				let xPrev1 = scanMin;

				for (let i = 0; i <= n; i++) {
					const x = scanMin + i * step;
					const y = this.safeEval(item.fn, { x });

					if (y !== null && yPrev1 !== null && yPrev2 !== null) {
						const d1 = yPrev1 - yPrev2;
						const d2 = y - yPrev1;
						if (
							d1 * d2 <= 0 &&
							!(d1 === 0 && d2 === 0) &&
							Math.abs(d1) < 2.5 &&
							Math.abs(d2) < 2.5 &&
							Math.abs(yPrev1) <= 80
						) {
							extrema.push({ x: xPrev1, y: yPrev1 });
						}
					}

					yPrev2 = yPrev1;
					yPrev1 = y;
					xPrev1 = x;
				}

				const isOscillating = extrema.length >= 4;
				for (const pt of extrema) {
					if (isOscillating) {
						if (pt.x >= this.settings.defaultXMin && pt.x <= this.settings.defaultXMax) {
							interestY.push(pt.y);
						}
					} else {
						interestX.push(pt.x);
						interestY.push(pt.y);
					}
				}
			}
		}

		for (const px of interestX) {
			if (px < xMin) xMin = this.roundOutward(px * 1.15, 5, "down");
			if (px > xMax) xMax = this.roundOutward(px * 1.15, 5, "up");
		}

		for (const py of interestY) {
			if (py < yMin) yMin = this.roundOutward(py * 1.18, 5, "down");
			if (py > yMax) yMax = this.roundOutward(py * 1.18, 5, "up");
		}

		return { xMin, xMax, yMin, yMax };
	}

	private roundOutward(val: number, step: number, dir: "up" | "down"): number {
		return dir === "up" ? Math.ceil(val / step) * step : Math.floor(val / step) * step;
	}

	private formatTickLabel(val: number): string {
		if (val < 0) return `\u2212${Math.abs(val)}`;
		return String(val);
	}

	private safeEval(fn: EvalFunction, scope: Record<string, number>): number | null {
		try {
			const res: unknown = fn.evaluate({ ...SCOPE_OVERRIDES, ...scope });
			if (typeof res === "number" && Number.isFinite(res)) {
				return res;
			}
			return null;
		} catch {
			return null;
		}
	}

	/** Evaluates f at z = re + i·im. Returns null if mathjs throws or returns a non-number. */
	private safeEvalComplex(fn: EvalFunction, re: number, im: number): { re: number; im: number } | null {
		try {
			return toComplexParts(fn.evaluate({ ...SCOPE_OVERRIDES, z: complex(re, im) }));
		} catch {
			return null;
		}
	}

	private complexImageCache: Map<string, string> = new Map();

	/**
	 * Renders the domain coloring of f over `bounds` into a PNG data URL.
	 * Pixels are sampled at their centres. Results are cached so theme switches
	 * and re-renders of the same block do not re-evaluate f.
	 */
	private renderDomainColoring(
		item: ParsedItem,
		bounds: AxisBounds,
		pixelWidth: number,
		pixelHeight: number
	): string | null {
		if (!item.fn) return null;
		const style = item.complexStyle ?? this.settings.complexStyle;
		const key = [
			item.rawLabel,
			style,
			this.settings.logIsBase10,
			bounds.xMin,
			bounds.xMax,
			bounds.yMin,
			bounds.yMax,
			pixelWidth,
			pixelHeight,
		].join("|");
		const cached = this.complexImageCache.get(key);
		if (cached) return cached;

		const canvas = document.createElement("canvas");
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
		const ctx = canvas.getContext("2d");
		if (!ctx) return null;
		const image = ctx.createImageData(pixelWidth, pixelHeight);
		const data = image.data;
		const xSpan = bounds.xMax - bounds.xMin;
		const ySpan = bounds.yMax - bounds.yMin;

		for (let row = 0; row < pixelHeight; row++) {
			const im = bounds.yMax - ((row + 0.5) / pixelHeight) * ySpan;
			for (let col = 0; col < pixelWidth; col++) {
				const re = bounds.xMin + ((col + 0.5) / pixelWidth) * xSpan;
				const w = this.safeEvalComplex(item.fn, re, im);
				const [r, g, b, a] = w ? domainColor(w.re, w.im, style) : [0, 0, 0, 0];
				const o = (row * pixelWidth + col) * 4;
				data[o] = r;
				data[o + 1] = g;
				data[o + 2] = b;
				data[o + 3] = a;
			}
		}
		ctx.putImageData(image, 0, 0);
		const url = canvas.toDataURL("image/png");

		if (this.complexImageCache.size >= COMPLEX_CACHE_LIMIT) {
			const oldest = this.complexImageCache.keys().next().value;
			if (oldest !== undefined) this.complexImageCache.delete(oldest);
		}
		this.complexImageCache.set(key, url);
		return url;
	}

	private getNiceStep(span: number, targetTicks: number): number {
		const raw = span / targetTicks;
		const mag = Math.pow(10, Math.floor(Math.log10(raw)));
		const norm = raw / mag;
		if (norm <= 1.5) return 1 * mag;
		if (norm <= 3) return 2 * mag;
		if (norm <= 7) return 5 * mag;
		return 10 * mag;
	}

	private buildSvgElement(
		items: ParsedItem[],
		bounds: AxisBounds,
		isDark: boolean,
		layout: Layout,
		complexItem: ParsedItem | null
	): SVGSVGElement {
		const { svgHeight, plotBottom, plotHeight } = layout;
		const complexMode = complexItem !== null;
		const ns = "http://www.w3.org/2000/svg";
		const svg = document.createElementNS(ns, "svg");
		svg.setAttribute("viewBox", `0 0 ${SVG_WIDTH} ${svgHeight}`);
		svg.setAttribute("width", String(SVG_WIDTH));
		svg.setAttribute("height", String(svgHeight));
		svg.setAttribute("xmlns", ns);
		svg.classList.add("qp-svg");

		const axisColor = isDark ? "#d4d4d8" : "#333333";
		// Over a domain-colored image, opaque gray grid lines look muddy; use a translucent overlay.
		const gridColor = complexMode
			? isDark
				? "rgba(0, 0, 0, 0.28)"
				: "rgba(255, 255, 255, 0.45)"
			: isDark
				? "#333842"
				: "#d4d4d4";
		const haloColor = isDark ? "#1e1e22" : "#ffffff";

		const toSvgX = (mx: number) =>
			PLOT_LEFT + ((mx - bounds.xMin) / (bounds.xMax - bounds.xMin)) * PLOT_WIDTH;
		const toSvgY = (my: number) =>
			PLOT_TOP + ((bounds.yMax - my) / (bounds.yMax - bounds.yMin)) * plotHeight;

		const originX = Math.max(PLOT_LEFT, Math.min(PLOT_RIGHT, toSvgX(0)));
		const originY = Math.max(PLOT_TOP + 12, Math.min(plotBottom - 12, toSvgY(0)));

		// Tick numbers sit on top of the colored image in complex mode, so give them a halo.
		const haloTickLabel = (el: SVGElement) => {
			if (!complexMode) return;
			el.setAttribute("stroke", haloColor);
			el.setAttribute("stroke-width", "4");
			el.setAttribute("stroke-linejoin", "round");
			el.setAttribute("paint-order", "stroke fill");
		};

		const clipId = `qp-clip-${Math.random().toString(36).slice(2, 9)}`;
		const defs = document.createElementNS(ns, "defs");
		const clipPath = document.createElementNS(ns, "clipPath");
		clipPath.setAttribute("id", clipId);
		const clipRect = document.createElementNS(ns, "rect");
		clipRect.setAttribute("x", String(PLOT_LEFT));
		clipRect.setAttribute("y", String(PLOT_TOP - 6));
		clipRect.setAttribute("width", String(PLOT_WIDTH));
		clipRect.setAttribute("height", String(svgHeight - (PLOT_TOP - 6)));
		clipPath.appendChild(clipRect);
		defs.appendChild(clipPath);
		svg.appendChild(defs);

		// 0. Domain coloring of f(z), drawn underneath everything else.
		if (complexItem) {
			const quality = Math.max(0.1, Math.min(1, this.settings.complexQuality || 0.5));
			const pixelWidth = Math.max(16, Math.round(PLOT_WIDTH * quality));
			const pixelHeight = Math.max(16, Math.round(plotHeight * quality));
			const url = this.renderDomainColoring(complexItem, bounds, pixelWidth, pixelHeight);
			if (url) {
				const img = document.createElementNS(ns, "image");
				img.setAttribute("x", String(PLOT_LEFT));
				img.setAttribute("y", String(PLOT_TOP));
				img.setAttribute("width", String(PLOT_WIDTH));
				img.setAttribute("height", String(plotHeight));
				img.setAttribute("preserveAspectRatio", "none");
				img.setAttribute("href", url);
				img.classList.add("qp-domain-coloring");
				svg.appendChild(img);
			}
		}

		const xStep = this.getNiceStep(bounds.xMax - bounds.xMin, 6);
		const xTicks: number[] = [];
		const firstXTick = Math.ceil(bounds.xMin / xStep) * xStep;
		for (let t = firstXTick; t <= bounds.xMax; t = Number((t + xStep).toFixed(6))) {
			if (Math.abs(t) > 1e-6 && toSvgX(t) > PLOT_LEFT + 18 && toSvgX(t) < PLOT_RIGHT - 18) {
				xTicks.push(t);
			}
		}

		// 1. Gridlines
		const gridGroup = document.createElementNS(ns, "g");
		for (const tick of xTicks) {
			const px = toSvgX(tick);
			const line = document.createElementNS(ns, "line");
			line.setAttribute("x1", px.toFixed(1));
			line.setAttribute("y1", "10");
			line.setAttribute("x2", px.toFixed(1));
			line.setAttribute("y2", String(complexMode ? plotBottom : svgHeight));
			line.setAttribute("stroke", gridColor);
			line.setAttribute("stroke-width", "1.1");
			gridGroup.appendChild(line);
		}

		const yExpanded =
			bounds.yMin < this.settings.defaultYMin || bounds.yMax > this.settings.defaultYMax;
		const yTicks: number[] = [];
		if (yExpanded || complexMode || layout.forceYTicks) {
			// Complex plots use equal scales on both axes, so aim for the same tick density per
			// pixel as the real axis, with at least a few ticks on short imaginary axes.
			const yStep = complexMode
				? this.getNiceStep(
						bounds.yMax - bounds.yMin,
						Math.max(3, Math.round((6 * plotHeight) / PLOT_WIDTH))
					)
				: this.getNiceStep(bounds.yMax - bounds.yMin, 5);
			const firstYTick = Math.ceil(bounds.yMin / yStep) * yStep;
			for (let t = firstYTick; t <= bounds.yMax; t = Number((t + yStep).toFixed(6))) {
				if (Math.abs(t) > 1e-6 && toSvgY(t) > PLOT_TOP + 16 && toSvgY(t) < plotBottom - 10) {
					yTicks.push(t);
					const py = toSvgY(t);
					const hline = document.createElementNS(ns, "line");
					hline.setAttribute("x1", String(PLOT_LEFT));
					hline.setAttribute("y1", py.toFixed(1));
					hline.setAttribute("x2", String(PLOT_RIGHT));
					hline.setAttribute("y2", py.toFixed(1));
					hline.setAttribute("stroke", gridColor);
					hline.setAttribute("stroke-width", "1");
					hline.setAttribute("stroke-dasharray", "3, 3");
					gridGroup.appendChild(hline);
				}
			}
		}
		svg.appendChild(gridGroup);

		// 2. Shaded Areas / Sets
		const areaGroup = document.createElementNS(ns, "g");
		areaGroup.setAttribute("clip-path", `url(#${clipId})`);
		for (const item of items) {
			if (item.kind === "area" && item.fn && item.areaRange) {
				const d = this.buildAreaPath(item.fn, item.fn2, item.areaRange, toSvgX, toSvgY);
				if (d) {
					const areaPath = document.createElementNS(ns, "path");
					areaPath.setAttribute("d", d);
					areaPath.setAttribute("fill", item.color);
					areaPath.setAttribute("fill-opacity", isDark ? "0.24" : "0.18");
					areaPath.setAttribute("stroke", item.color);
					areaPath.setAttribute("stroke-width", "1.4");
					areaPath.setAttribute("stroke-opacity", "0.75");
					areaGroup.appendChild(areaPath);
				}
			}
		}
		svg.appendChild(areaGroup);

		// 3. Axes, Ticks, Arrowheads, and TikZ-Style Numbers
		const axesGroup = document.createElementNS(ns, "g");

		const xAxis = document.createElementNS(ns, "line");
		xAxis.setAttribute("x1", String(PLOT_LEFT));
		xAxis.setAttribute("y1", originY.toFixed(1));
		xAxis.setAttribute("x2", String(PLOT_RIGHT));
		xAxis.setAttribute("y2", originY.toFixed(1));
		xAxis.setAttribute("stroke", axisColor);
		xAxis.setAttribute("stroke-width", "1.6");
		axesGroup.appendChild(xAxis);

		const xArrow = document.createElementNS(ns, "polygon");
		xArrow.setAttribute(
			"points",
			`${PLOT_RIGHT + 8},${originY.toFixed(1)} ${PLOT_RIGHT - 5},${(originY - 5.5).toFixed(1)} ${PLOT_RIGHT - 5},${(originY + 5.5).toFixed(1)}`
		);
		xArrow.setAttribute("fill", axisColor);
		axesGroup.appendChild(xArrow);

		const yAxis = document.createElementNS(ns, "line");
		yAxis.setAttribute("x1", originX.toFixed(1));
		yAxis.setAttribute("y1", String(svgHeight));
		yAxis.setAttribute("x2", originX.toFixed(1));
		yAxis.setAttribute("y2", "20");
		yAxis.setAttribute("stroke", axisColor);
		yAxis.setAttribute("stroke-width", "1.6");
		axesGroup.appendChild(yAxis);

		const yArrow = document.createElementNS(ns, "polygon");
		yArrow.setAttribute(
			"points",
			`${originX.toFixed(1)},11 ${(originX - 5.5).toFixed(1)},24 ${(originX + 5.5).toFixed(1)},24`
		);
		yArrow.setAttribute("fill", axisColor);
		axesGroup.appendChild(yArrow);

		for (const tick of xTicks) {
			const px = toSvgX(tick);

			const tickMark = document.createElementNS(ns, "line");
			tickMark.setAttribute("x1", px.toFixed(1));
			tickMark.setAttribute("y1", (originY - 6).toFixed(1));
			tickMark.setAttribute("x2", px.toFixed(1));
			tickMark.setAttribute("y2", (originY + 6).toFixed(1));
			tickMark.setAttribute("stroke", axisColor);
			tickMark.setAttribute("stroke-width", "1.6");
			axesGroup.appendChild(tickMark);

			const label = document.createElementNS(ns, "text");
			label.setAttribute("x", px.toFixed(1));
			label.setAttribute("y", (originY + 28).toFixed(1));
			label.setAttribute("text-anchor", "middle");
			label.setAttribute("fill", axisColor);
			label.setAttribute("font-family", TIKZ_FONT_FAMILY);
			label.setAttribute("font-size", "20");
			label.textContent = this.formatTickLabel(tick);
			haloTickLabel(label);
			axesGroup.appendChild(label);
		}

		for (const tick of yTicks) {
			const py = toSvgY(tick);

			const tickMark = document.createElementNS(ns, "line");
			tickMark.setAttribute("x1", (originX - 5).toFixed(1));
			tickMark.setAttribute("y1", py.toFixed(1));
			tickMark.setAttribute("x2", (originX + 5).toFixed(1));
			tickMark.setAttribute("y2", py.toFixed(1));
			tickMark.setAttribute("stroke", axisColor);
			tickMark.setAttribute("stroke-width", "1.5");
			axesGroup.appendChild(tickMark);

			const label = document.createElementNS(ns, "text");
			label.setAttribute("x", (originX - 10).toFixed(1));
			label.setAttribute("y", (py + 6).toFixed(1));
			label.setAttribute("text-anchor", "end");
			label.setAttribute("fill", axisColor);
			label.setAttribute("font-family", TIKZ_FONT_FAMILY);
			label.setAttribute("font-size", "17");
			label.textContent = complexMode ? formatImaginaryTick(tick) : this.formatTickLabel(tick);
			haloTickLabel(label);
			axesGroup.appendChild(label);
		}

		if (bounds.xMin < 0 && bounds.xMax > 0 && bounds.yMin < 0 && bounds.yMax > 0) {
			const zeroLabel = document.createElementNS(ns, "text");
			zeroLabel.setAttribute("x", (originX - 10).toFixed(1));
			zeroLabel.setAttribute("y", (originY + 26).toFixed(1));
			zeroLabel.setAttribute("text-anchor", "end");
			zeroLabel.setAttribute("fill", axisColor);
			zeroLabel.setAttribute("font-family", TIKZ_FONT_FAMILY);
			zeroLabel.setAttribute("font-size", "20");
			zeroLabel.textContent = "0";
			haloTickLabel(zeroLabel);
			axesGroup.appendChild(zeroLabel);
		}

		svg.appendChild(axesGroup);

		// 4. Plotted Curves, Points, and Asymptotes
		const plotGroup = document.createElementNS(ns, "g");
		plotGroup.setAttribute("clip-path", `url(#${clipId})`);

		for (const item of items) {
			const dashArray = this.getDashArray(item.lineStyle, this.settings.strokeWidth);

			if (item.kind === "function" && item.fn) {
				const d = this.sampleFunctionPath(item.fn, bounds, toSvgX, toSvgY);
				if (d) {
					const path = document.createElementNS(ns, "path");
					path.setAttribute("d", d);
					path.setAttribute("fill", "none");
					path.setAttribute("stroke", item.color);
					path.setAttribute("stroke-width", String(this.settings.strokeWidth));
					path.setAttribute("stroke-linecap", "round");
					path.setAttribute("stroke-linejoin", "round");
					if (dashArray) path.setAttribute("stroke-dasharray", dashArray);
					plotGroup.appendChild(path);
				}
			} else if (
				item.kind === "parametric" &&
				item.paramX &&
				item.paramY &&
				item.paramRange
			) {
				const d = this.sampleParametricPath(
					item.paramX,
					item.paramY,
					item.paramRange,
					toSvgX,
					toSvgY
				);
				if (d) {
					const path = document.createElementNS(ns, "path");
					path.setAttribute("d", d);
					path.setAttribute("fill", "none");
					path.setAttribute("stroke", item.color);
					path.setAttribute("stroke-width", String(this.settings.strokeWidth));
					path.setAttribute("stroke-linecap", "round");
					path.setAttribute("stroke-linejoin", "round");
					if (dashArray) path.setAttribute("stroke-dasharray", dashArray);
					plotGroup.appendChild(path);
				}
			} else if (item.kind === "vline" && item.vlineX !== undefined) {
				const px = toSvgX(item.vlineX);
				const vline = document.createElementNS(ns, "line");
				vline.setAttribute("x1", px.toFixed(1));
				vline.setAttribute("y1", "10");
				vline.setAttribute("x2", px.toFixed(1));
				vline.setAttribute("y2", String(svgHeight));
				vline.setAttribute("stroke", item.color);
				vline.setAttribute("stroke-width", String(this.settings.strokeWidth * 0.8));
				if (dashArray) vline.setAttribute("stroke-dasharray", dashArray);
				plotGroup.appendChild(vline);
			} else if (item.kind === "point" && item.point) {
				const circle = document.createElementNS(ns, "circle");
				circle.setAttribute("cx", toSvgX(item.point.x).toFixed(1));
				circle.setAttribute("cy", toSvgY(item.point.y).toFixed(1));
				circle.setAttribute("r", String(this.settings.strokeWidth * 1.7));
				circle.setAttribute("fill", item.color);
				if (complexMode) {
					// Keep marked zeros/poles visible on top of the colored background.
					circle.setAttribute("stroke", haloColor);
					circle.setAttribute("stroke-width", "1.5");
				}
				plotGroup.appendChild(circle);
			}
		}

		svg.appendChild(plotGroup);

		// 5. Smart In-SVG Callout Labels
		const labelGroup = document.createElementNS(ns, "g");
		const placedBoxes: LabelBox[] = [];

		for (const item of items) {
			if (!item.label) continue;
			const candidate = this.computeLabelPlacement(item, bounds, toSvgX, toSvgY);
			if (!candidate) continue;

			const estWidth = Math.max(28, item.label.length * 10 + 10);
			const estHeight = 22;

			let x = candidate.x;
			let anchor = candidate.anchor;
			if (anchor === "start" && x + estWidth > PLOT_RIGHT - 4) {
				anchor = "end";
				x = Math.max(PLOT_LEFT + estWidth + 4, x - 14);
			} else if (anchor === "end" && x - estWidth < PLOT_LEFT + 4) {
				anchor = "start";
				x = Math.min(PLOT_RIGHT - estWidth - 4, x + 14);
			}

			let y = Math.max(PLOT_TOP + 20, Math.min(svgHeight - 8, candidate.y));
			const nudges = [0, -24, 24, -48, 48, -72, 72];
			for (const dy of nudges) {
				const testY = y + dy;
				if (testY < PLOT_TOP + 18 || testY > svgHeight - 6) continue;
				const box = this.makeLabelBox(x, testY, estWidth, estHeight, anchor);
				if (!placedBoxes.some((b) => this.boxesOverlap(b, box))) {
					y = testY;
					placedBoxes.push(box);
					break;
				}
			}

			const textEl = document.createElementNS(ns, "text");
			textEl.setAttribute("x", x.toFixed(1));
			textEl.setAttribute("y", y.toFixed(1));
			textEl.setAttribute("text-anchor", anchor);
			textEl.setAttribute("fill", item.color);
			textEl.setAttribute("stroke", haloColor);
			textEl.setAttribute("stroke-width", "4.5");
			textEl.setAttribute("stroke-linejoin", "round");
			textEl.setAttribute("paint-order", "stroke fill");
			textEl.setAttribute("font-family", TIKZ_FONT_FAMILY);
			textEl.setAttribute("font-size", "20");
			textEl.setAttribute("font-weight", "500");
			textEl.textContent = item.label;
			labelGroup.appendChild(textEl);
		}

		svg.appendChild(labelGroup);
		return svg;
	}

	private computeLabelPlacement(
		item: ParsedItem,
		bounds: AxisBounds,
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): LabelCandidate | null {
		const xSpan = bounds.xMax - bounds.xMin;
		const ySpan = bounds.yMax - bounds.yMin;

		if (item.kind === "point" && item.point) {
			const sx = toSvgX(item.point.x);
			const sy = toSvgY(item.point.y);
			const nearRight = sx > PLOT_RIGHT - 120;
			const nearTop = sy < PLOT_TOP + 28;
			return {
				x: nearRight ? sx - 10 : sx + 10,
				y: nearTop ? sy + 20 : sy - 8,
				anchor: nearRight ? "end" : "start",
			};
		}

		if (item.kind === "vline" && item.vlineX !== undefined) {
			const sx = toSvgX(item.vlineX);
			if (sx < PLOT_LEFT || sx > PLOT_RIGHT) return null;
			const nearRight = sx > PLOT_RIGHT - 120;
			return {
				x: nearRight ? sx - 8 : sx + 8,
				y: PLOT_TOP + 24,
				anchor: nearRight ? "end" : "start",
			};
		}

		if (item.kind === "area" && item.fn && item.areaRange) {
			const [a, b] = item.areaRange;
			const midX = (a + b) / 2;
			const y1 = this.safeEval(item.fn, { x: midX });
			if (y1 === null) return null;
			const y2 = item.fn2 ? this.safeEval(item.fn2, { x: midX }) ?? 0 : 0;
			const midY = (y1 + y2) / 2;
			return {
				x: toSvgX(midX),
				y: toSvgY(midY) + 6,
				anchor: "middle",
			};
		}

		if (item.kind === "parametric" && item.paramX && item.paramY && item.paramRange) {
			const [t0, t1] = item.paramRange;
			const steps = 250;
			let bestScore = -Infinity;
			let bestSx = 0;
			let bestSy = 0;

			for (let i = 0; i <= steps; i++) {
				const t = t0 + ((t1 - t0) * i) / steps;
				const px = this.safeEval(item.paramX, { t });
				const py = this.safeEval(item.paramY, { t });
				if (px === null || py === null) continue;
				if (px < bounds.xMin + xSpan * 0.05 || px > bounds.xMax - xSpan * 0.08) continue;
				if (py < bounds.yMin + ySpan * 0.08 || py > bounds.yMax - ySpan * 0.08) continue;

				const sx = toSvgX(px);
				const sy = toSvgY(py);
				const score = sx - 0.35 * sy;
				if (score > bestScore) {
					bestScore = score;
					bestSx = sx;
					bestSy = sy;
				}
			}

			if (bestScore === -Infinity) return null;
			return {
				x: bestSx + 8,
				y: bestSy - 6,
				anchor: "start",
			};
		}

		if (item.kind === "function" && item.fn) {
			if (item.labelAtX !== undefined) {
				const y = this.safeEval(item.fn, { x: item.labelAtX });
				if (y !== null) {
					return {
						x: toSvgX(item.labelAtX) + 8,
						y: toSvgY(y) - 8,
						anchor: "start",
					};
				}
			}

			const rightLimit = bounds.xMax - xSpan * 0.06;
			const leftLimit = bounds.xMin + xSpan * 0.06;
			const yLow = bounds.yMin + ySpan * 0.1;
			const yHigh = bounds.yMax - ySpan * 0.1;
			const steps = 500;
			const dx = (rightLimit - leftLimit) / steps;

			for (let i = 0; i <= steps; i++) {
				const x = rightLimit - i * dx;
				const y = this.safeEval(item.fn, { x });
				if (y === null || y < yLow || y > yHigh) continue;

				if (Math.abs(y) < ySpan * 0.04 && i < steps - 15) continue;

				const sx = toSvgX(x);
				const sy = toSvgY(y);
				const prevY = this.safeEval(item.fn, { x: x - dx });
				const risingOnScreen = prevY !== null && toSvgY(prevY) > sy;

				const nearRightEdge = sx > PLOT_RIGHT - 100;
				return {
					x: nearRightEdge ? sx - 10 : sx + 8,
					y: risingOnScreen ? sy + 16 : sy - 8,
					anchor: nearRightEdge ? "end" : "start",
				};
			}
		}

		return null;
	}

	private makeLabelBox(
		x: number,
		y: number,
		width: number,
		height: number,
		anchor: "start" | "middle" | "end"
	): LabelBox {
		const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
		return {
			left: left - 4,
			right: left + width + 4,
			top: y - height + 2,
			bottom: y + 4,
		};
	}

	private boxesOverlap(a: LabelBox, b: LabelBox): boolean {
		return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
	}

	private buildAreaPath(
		fn1: EvalFunction,
		fn2: EvalFunction | undefined,
		range: [number, number],
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): string {
		const [a, b] = range;
		const steps = 400;
		const topPts: string[] = [];
		const bottomPts: string[] = [];

		for (let i = 0; i <= steps; i++) {
			const x = a + ((b - a) * i) / steps;
			const y1 = this.safeEval(fn1, { x });
			if (y1 === null) continue;
			const sx = toSvgX(x).toFixed(2);
			topPts.push(`${sx} ${toSvgY(y1).toFixed(2)}`);

			if (fn2) {
				const y2 = this.safeEval(fn2, { x });
				if (y2 !== null) {
					bottomPts.push(`${sx} ${toSvgY(y2).toFixed(2)}`);
				}
			}
		}

		if (topPts.length < 2) return "";

		if (fn2 && bottomPts.length >= 2) {
			bottomPts.reverse();
			return `M ${topPts.join(" L ")} L ${bottomPts.join(" L ")} Z`;
		} else {
			const zeroY = toSvgY(0).toFixed(2);
			const startX = toSvgX(a).toFixed(2);
			const endX = toSvgX(b).toFixed(2);
			return `M ${startX} ${zeroY} L ${topPts.join(" L ")} L ${endX} ${zeroY} Z`;
		}
	}

	private sampleParametricPath(
		paramX: EvalFunction,
		paramY: EvalFunction,
		range: [number, number],
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): string {
		const [t0, t1] = range;
		const steps = 1000;
		const segments: string[] = [];
		let penDown = false;

		for (let i = 0; i <= steps; i++) {
			const t = t0 + ((t1 - t0) * i) / steps;
			const x = this.safeEval(paramX, { t });
			const y = this.safeEval(paramY, { t });
			if (x === null || y === null) {
				penDown = false;
				continue;
			}
			const sx = toSvgX(x).toFixed(2);
			const sy = toSvgY(y).toFixed(2);
			segments.push(penDown ? `L ${sx} ${sy}` : `M ${sx} ${sy}`);
			penDown = true;
		}
		return segments.join(" ");
	}

	private sampleFunctionPath(
		fn: EvalFunction,
		bounds: AxisBounds,
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): string {
		const samples = 2400;
		const xSpan = bounds.xMax - bounds.xMin;
		const ySpan = bounds.yMax - bounds.yMin;
		const dx = xSpan / samples;
		const padY = ySpan * 0.1;

		const segments: string[] = [];
		let penDown = false;
		let prevY: number | null = null;
		let prevInBounds = false;

		for (let i = 0; i <= samples; i++) {
			const x = bounds.xMin + i * dx;
			const y = this.safeEval(fn, { x });

			if (y === null) {
				penDown = false;
				prevY = null;
				continue;
			}

			const inBounds = y >= bounds.yMin - padY && y <= bounds.yMax + padY;
			const isJump = prevY !== null && Math.abs(y - prevY) > ySpan * 1.15;

			if (isJump) {
				penDown = false;
			}

			if (inBounds) {
				const sx = toSvgX(x).toFixed(2);
				const sy = toSvgY(y).toFixed(2);

				if (!penDown) {
					if (prevY !== null && !isJump && !prevInBounds) {
						const clampedPrevY = Math.max(
							bounds.yMin - ySpan * 0.3,
							Math.min(bounds.yMax + ySpan * 0.3, prevY)
						);
						const prevSx = toSvgX(x - dx).toFixed(2);
						const prevSy = toSvgY(clampedPrevY).toFixed(2);
						segments.push(`M ${prevSx} ${prevSy} L ${sx} ${sy}`);
					} else {
						segments.push(`M ${sx} ${sy}`);
					}
					penDown = true;
				} else {
					segments.push(`L ${sx} ${sy}`);
				}
			} else {
				if (penDown && !isJump) {
					const clampedY = Math.max(
						bounds.yMin - ySpan * 0.3,
						Math.min(bounds.yMax + ySpan * 0.3, y)
					);
					const sx = toSvgX(x).toFixed(2);
					const sy = toSvgY(clampedY).toFixed(2);
					segments.push(`L ${sx} ${sy}`);
				}
				penDown = false;
			}

			prevY = y;
			prevInBounds = inBounds;
		}

		return segments.join(" ");
	}

	private getDashArray(style: LineStyle, width: number): string | null {
		switch (style) {
			case "dashed":
				return `${width * 3.5}, ${width * 2.5}`;
			case "dotted":
				return `0.1, ${width * 2.4}`;
			case "dashdot":
				return `${width * 3.5}, ${width * 2}, 0.1, ${width * 2}`;
			case "solid":
			default:
				return null;
		}
	}
}

class QuickPlotSettingTab extends PluginSettingTab {
	plugin: QuickPlotPlugin;

	constructor(app: App, plugin: QuickPlotPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Theme mode")
			.setDesc("Auto-detects Obsidian Dark/Light mode or locks to a chosen theme.")
			.addDropdown((drop) =>
				drop
					.addOption("auto", "Auto-detect Obsidian theme")
					.addOption("dark", "Dark mode (light gray axes)")
					.addOption("light", "Light mode (charcoal axes)")
					.setValue(this.plugin.settings.themeMode)
					.onChange(async (value) => {
						this.plugin.settings.themeMode = value as ThemeMode;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Auto-expand axes for extrema & points")
			.setDesc(
				"Keeps [-15, 15] x [-5, 5] by default, but expands automatically if a vertex, local min/max, point, or set lies outside."
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.autoExpandAxes)
					.onChange(async (value) => {
						this.plugin.settings.autoExpandAxes = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Dark mode color order")
			.setDesc("Comma-separated hex colors used in order (1st, 2nd, 3rd...) in Dark Mode.")
			.addText((text) =>
				text
					.setValue(this.plugin.settings.darkPalette.join(", "))
					.onChange(async (value) => {
						const colors = value
							.split(",")
							.map((c) => c.trim())
							.filter(Boolean);
						if (colors.length > 0) {
							this.plugin.settings.darkPalette = colors;
							await this.plugin.saveSettings();
						}
					})
			);

		new Setting(containerEl)
			.setName("Light mode color order")
			.setDesc("Comma-separated hex colors used in order (1st, 2nd, 3rd...) in Light Mode.")
			.addText((text) =>
				text
					.setValue(this.plugin.settings.lightPalette.join(", "))
					.onChange(async (value) => {
						const colors = value
							.split(",")
							.map((c) => c.trim())
							.filter(Boolean);
						if (colors.length > 0) {
							this.plugin.settings.lightPalette = colors;
							await this.plugin.saveSettings();
						}
					})
			);

		new Setting(containerEl)
			.setName("Default line style")
			.setDesc("Used when no style is specified in brackets.")
			.addDropdown((drop) =>
				drop
					.addOption("solid", "Solid")
					.addOption("dashed", "Dashed")
					.addOption("dotted", "Dotted")
					.addOption("dashdot", "Dash-dot")
					.setValue(this.plugin.settings.defaultLineStyle)
					.onChange(async (value) => {
						this.plugin.settings.defaultLineStyle = value as LineStyle;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Curve thickness (px)")
			.setDesc("Stroke width of plotted curves (default: 2.6).")
			.addSlider((slider) =>
				slider
					.setLimits(1, 5, 0.2)
					.setValue(this.plugin.settings.strokeWidth)
					.onChange(async (value) => {
						this.plugin.settings.strokeWidth = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Code block keyword")
			.setDesc("Fenced code block identifier (reload Obsidian after changing).")
			.addText((text) =>
				text
					.setPlaceholder("plot")
					.setValue(this.plugin.settings.codeBlockLanguage)
					.onChange(async (value) => {
						this.plugin.settings.codeBlockLanguage = value.trim() || "plot";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Interpret log(x) as base-10")
			.setDesc("Off: log(x) and ln(x) compute natural log. On: log(x) computes log10(x).")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.logIsBase10)
					.onChange(async (value) => {
						this.plugin.settings.logIsBase10 = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Complex plot style")
			.setDesc(
				"Domain coloring for f(z) blocks. Bands: hue = arg, brightness bands per power of 2 of |f|. Plain: zeros black, poles white. Phase: hue only. Override per line with [bands], [plain] or [phase]."
			)
			.addDropdown((drop) =>
				drop
					.addOption("bands", "Bands (enhanced phase portrait)")
					.addOption("plain", "Plain (zeros black, poles white)")
					.addOption("phase", "Phase only")
					.setValue(this.plugin.settings.complexStyle)
					.onChange(async (value) => {
						this.plugin.settings.complexStyle = value as ComplexStyle;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Complex plot resolution")
			.setDesc(
				"Fraction of full resolution used to sample f(z) (default 0.5). Higher is sharper but slower."
			)
			.addSlider((slider) =>
				slider
					.setLimits(0.2, 1, 0.1)
					.setValue(this.plugin.settings.complexQuality)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.complexQuality = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Show legend below graph")
			.setDesc("Displays color-coded labels for each plotted item underneath the SVG.")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showLegend)
					.onChange(async (value) => {
						this.plugin.settings.showLegend = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Show hover coordinates")
			.setDesc("Displays live (x, y) cursor coordinates when hovering over a graph.")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showHoverCoords)
					.onChange(async (value) => {
						this.plugin.settings.showHoverCoords = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Max graph width (px)")
			.setDesc("Set to 0 to span the full width of your note, or enter a fixed pixel cap.")
			.addText((text) =>
				text
					.setValue(String(this.plugin.settings.maxWidthPx))
					.onChange(async (value) => {
						const num = Number(value);
						this.plugin.settings.maxWidthPx = Number.isFinite(num) && num >= 0 ? num : 0;
						await this.plugin.saveSettings();
					})
			);
	}
}