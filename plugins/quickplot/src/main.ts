import {
	App,
	MarkdownPostProcessorContext,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
} from "obsidian";
import {
	add as mAdd,
	compile,
	complex,
	divide as mDivide,
	erf as mErf,
	EvalFunction,
	gamma as mGamma,
	lgamma as mLgamma,
	multiply as mMultiply,
	parse,
} from "mathjs";
import {
	COMPLEX_STYLES,
	ComplexStyle,
	domainColor,
	equalAspectPlotHeight,
	erfComplex,
	formatComplex,
	formatImaginaryTick,
	toComplexParts,
	usesComplexVariable,
	zetaComplex,
} from "./complex";
import {
	cauchyCoefficients,
	derivativeAt,
	evalPolynomial,
	ExprNode,
	numericDerivative,
	RIEMANN_RULES,
	RiemannPiece,
	RiemannRule,
	riemannSum,
	taylorCoefficients,
	UnsupportedError,
	UserFunction,
} from "./calculus";
import { marchingSquares, niceLevels, Polyline, robustRange, sampleGrid, viridis } from "./implicit";
import { Arrow, fieldArrows, isPhaseLine, parsePhaseSystem, PlaneField, traceOrbit } from "./fields";
import {
	formatSliderValue,
	parseParameterLine,
	parseSliderSpec,
	SliderSpec,
	stripInlineComment,
} from "./params";
import {
	groupConditions,
	interpolateCurve,
	isOdeLine,
	OdeCurve,
	OdeOrder,
	OdeRhs,
	parseOdeSpec,
	solveOde,
	InitialState,
} from "./ode";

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

/** erf for real and complex arguments (mathjs' erf is real-only). */
function erfAny(arg: unknown): unknown {
	if (typeof arg === "number") return mErf(arg);
	const z = toComplexParts(arg);
	if (!z) throw new Error("erf expects a number or a complex number");
	const w = erfComplex(z);
	return complex(w.re, w.im);
}

/** Euler Beta function B(a, b) = Γ(a) Γ(b) / Γ(a + b), real or complex. */
function betaAny(a: unknown, b: unknown): unknown {
	if (typeof a === "number" && typeof b === "number") {
		const direct = mGamma(a) * mGamma(b) / mGamma(a + b);
		if (Number.isFinite(direct)) return direct;
		if (a > 0 && b > 0) return Math.exp(mLgamma(a) + mLgamma(b) - mLgamma(a + b));
		return direct;
	}
	const ga = mGamma(a as never);
	const gb = mGamma(b as never);
	const gab = mGamma(mAdd(a as never, b as never) as never);
	return mDivide(mMultiply(ga, gb) as never, gab as never);
}

/** Functions that override or extend mathjs wherever plot expressions are evaluated. */
const SCOPE_OVERRIDES = { zeta: fastZeta, erf: erfAny, beta: betaAny };

/**
 * Per-block evaluation context: parameters (`a = 2`, sliders) and user functions
 * (`f(x) = ...`, plus their derivatives `f'`, `f''`). Every expression compiled for the
 * block sees this scope.
 */
interface BlockContext {
	scope: Record<string, unknown>;
	defs: Map<string, UserFunction>;
	/** Changes whenever a parameter value changes; part of image cache keys. */
	key: string;
}

/** Slider shown above a plot. */
interface SliderDef extends SliderSpec {
	name: string;
	value: number;
}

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
	showExportButtons: boolean;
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
	showExportButtons: true,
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
/** Matches a free variable y (not part of a longer name). */
const USES_Y = /(^|[^A-Za-z0-9_])y([^A-Za-z0-9_]|$)/;

interface AxisBounds {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
}

interface ParsedItem {
	kind:
		| "function"
		| "point"
		| "vline"
		| "area"
		| "parametric"
		| "complex"
		| "ode"
		| "implicit"
		| "inequality"
		| "contour"
		| "heatmap"
		| "vfield"
		| "phase"
		| "riemann"
		| "cgrid";
	/** True if the line set a line style in brackets (inequalities default to dashed/solid by strictness). */
	lineStyleExplicit?: boolean;
	/** Implicit curves and regions: F(x, y) = lhs - rhs, region test by relation. */
	relation?: "<" | "<=" | ">" | ">=";
	/** Explicit contour levels. */
	levels?: number[];
	/** Vector fields: equal-length arrows. */
	unitArrows?: boolean;
	/** Phase portraits: starting points. */
	phaseStarts?: Array<{ x: number; y: number }>;
	riemannRule?: RiemannRule;
	riemannN?: number;
	riemannSum?: number;
	riemannPieces?: RiemannPiece[];
	/** Conformal grid: source rectangle and number of lines; second color for the vertical lines. */
	gridSource?: AxisBounds;
	gridLines?: number;
	secondColor?: string;
	/** Dots drawn with the item (tangent point, Taylor centre). */
	markers?: Array<{ x: number; y: number }>;
	/** Preferred label position in SVG coordinates, set while drawing. */
	labelHint?: LabelCandidate;
	/** Evaluation context of the block (for heatmap cache keys and hover). */
	ctxKey?: string;
	/** Differential equations: y' = f(x, y) or y'' = f(x, y, y'). */
	odeOrder?: OdeOrder;
	odeStarts?: InitialState[];
	odeField?: boolean;
	/** Solutions computed while drawing; reused by the hover readout. */
	odeCurves?: OdeCurve[];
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
	/** Label the y-axis as imaginary (conformal grids in the w-plane). */
	imaginaryTicks?: boolean;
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

	/** Slider values per code block element, kept across theme re-renders. */
	private sliderValues: WeakMap<HTMLElement, Record<string, number>> = new WeakMap();

	/** Splits a block into lines, dropping blank lines and full-line or trailing comments. */
	private blockLines(source: string): string[] {
		return source
			.split("\n")
			.map((l) => l.trim())
			.filter((l) => l.length > 0 && !l.startsWith("//") && !l.startsWith("#"))
			.map((l) => stripInlineComment(l))
			.filter((l) => l.length > 0);
	}

	/**
	 * Renders a code block. Sliders (`a = 1 [slider: 0..5]`) get a panel above the plot;
	 * moving one redraws only the plot below it, so the slider keeps its drag.
	 */
	private renderGraphBlock(source: string, container: HTMLElement) {
		container.empty();
		const lines = this.blockLines(source);
		const values = this.sliderValues.get(container) ?? {};
		this.sliderValues.set(container, values);

		let sliders: SliderDef[] = [];
		try {
			sliders = this.findSliders(lines);
		} catch {
			sliders = [];
		}
		if (sliders.length === 0) {
			this.renderPlot(lines, container, values);
			return;
		}

		const panel = container.createDiv({ cls: "qp-sliders" });
		if (this.settings.maxWidthPx > 0) {
			panel.setCssProps({ "--qp-max-width": `${this.settings.maxWidthPx}px` });
		}
		const host = container.createDiv();
		let pending = false;
		const redraw = () => {
			if (pending) return;
			pending = true;
			window.requestAnimationFrame(() => {
				pending = false;
				this.renderPlot(lines, host, values);
			});
		};
		for (const s of sliders) {
			const current = values[s.name];
			const value =
				current !== undefined && current >= s.min && current <= s.max ? current : s.value;
			values[s.name] = value;
			const row = panel.createDiv({ cls: "qp-slider" });
			row.createSpan({ cls: "qp-slider-name", text: `${s.name} =` });
			const input = row.createEl("input");
			input.type = "range";
			input.min = String(s.min);
			input.max = String(s.max);
			input.step = String(s.step);
			input.value = String(value);
			const readout = row.createSpan({
				cls: "qp-slider-value",
				text: formatSliderValue(value, s.step),
			});
			input.addEventListener("input", () => {
				const v = Number(input.value);
				values[s.name] = v;
				readout.setText(formatSliderValue(v, s.step));
				redraw();
			});
		}
		this.renderPlot(lines, host, values);
	}

	/** Slider definitions in a block, in order. Bounds may use earlier parameters. */
	private findSliders(lines: string[]): SliderDef[] {
		const ctx = this.newContext();
		const out: SliderDef[] = [];
		for (const raw of lines) {
			const p = parseParameterLine(raw);
			if (!p) continue;
			const evalNumber = (e: string) => Number(this.cx(e, ctx).evaluate());
			const value = evalNumber(p.expr);
			if (!Number.isFinite(value)) continue;
			ctx.scope[p.name] = value;
			const spec = parseSliderSpec(p.options, value, evalNumber);
			if (spec) {
				out.push({ ...spec, name: p.name, value: Math.min(spec.max, Math.max(spec.min, value)) });
			}
		}
		return out;
	}

	private newContext(): BlockContext {
		return { scope: {}, defs: new Map(), key: "" };
	}

	/** Draws the plot of a block into `host`, replacing what was there. */
	private renderPlot(lines: string[], host: HTMLElement, sliderValues: Record<string, number>) {
		host.empty();
		const container = host;
		try {
			const isDark = this.isDarkTheme();

			const wrapper = container.createDiv({ cls: "qp-wrapper" });
			if (this.settings.maxWidthPx > 0) {
				wrapper.setCssProps({
					"--qp-max-width": `${this.settings.maxWidthPx}px`,
				});
			}

			const items: ParsedItem[] = [];
			const errors: string[] = [];
			let manualBounds: AxisBounds | null = null;
			let manualHeight: number | null = null;
			const ctx = this.newContext();

			// Parameters first, so functions may use parameters defined further down.
			const paramLines = new Set<number>();
			lines.forEach((line, idx) => {
				const p = parseParameterLine(line);
				if (!p) return;
				paramLines.add(idx);
				try {
					const v =
						sliderValues[p.name] ?? Number(this.cx(p.expr, ctx).evaluate());
					if (!Number.isFinite(v)) throw new Error(`"${p.expr}" is not a number`);
					ctx.scope[p.name] = v;
				} catch (err) {
					errors.push(`Line ${idx + 1} ("${line}"): ${(err as Error).message}`);
				}
			});
			ctx.key = JSON.stringify(
				Object.entries(ctx.scope).filter(([, v]) => typeof v === "number")
			);

			lines.forEach((line, idx) => {
				if (paramLines.has(idx)) return;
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
					const item = this.parseLine(line, idx, isDark, ctx);
					item.ctxKey = ctx.key;
					items.push(item);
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
			} else if (items.some((it) => it.kind === "cgrid")) {
				// Conformal grids live in the w-plane: fit the image and keep both axes at the same scale.
				bounds = manualBounds ?? this.computeGridBounds(items);
				layout =
					fixedHeight !== null
						? layoutForPlotHeight(fixedHeight - PLOT_TOP - LAYOUT_BOTTOM_MARGIN)
						: layoutForPlotHeight(
								equalAspectPlotHeight(
									PLOT_WIDTH,
									bounds.xMax - bounds.xMin,
									bounds.yMax - bounds.yMin,
									COMPLEX_MIN_PLOT_HEIGHT,
									COMPLEX_MAX_PLOT_HEIGHT
								)
							);
				layout = { ...layout, forceYTicks: true, imaginaryTicks: true };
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

			if (this.settings.showExportButtons) {
				const svgBtn = toolbar.createEl("button", { cls: "qp-copy-btn", text: "Copy SVG" });
				svgBtn.addEventListener("click", () => {
					void this.copySvg(svg);
				});
				const pngBtn = toolbar.createEl("button", { cls: "qp-copy-btn", text: "Copy PNG" });
				pngBtn.addEventListener("click", () => {
					void this.copyPng(svg, layout.svgHeight, isDark);
				});
			}

			// Scalar field for the hover readout (heatmap or contour), and vector fields.
			const scalarItem = drawnItems.find((it) => it.kind === "heatmap" || it.kind === "contour");
			const vectorItem = drawnItems.find((it) => it.kind === "vfield" || it.kind === "phase");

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
						// Values of the ODE solutions under the cursor, e.g. "y ≈ 0.37" or "y ≈ 0.37, 1.20".
						const odeValues: string[] = [];
						for (const it of drawnItems) {
							for (const c of it.odeCurves ?? []) {
								const v = interpolateCurve(c, mathX);
								if (v !== null && Math.abs(v) < 1e6) odeValues.push(v.toFixed(3));
							}
						}
						const shown = odeValues.slice(0, 4).join(", ") + (odeValues.length > 4 ? ", …" : "");
						let extra = odeValues.length ? `   y(${mathX.toFixed(2)}) ≈ ${shown}` : "";
						if (scalarItem?.fn) {
							const v = this.safeEval(scalarItem.fn, { x: mathX, y: mathY });
							extra += `   f = ${v === null ? "undefined" : this.formatValue(v)}`;
						} else if (vectorItem?.fn && vectorItem.fn2) {
							const p = this.safeEval(vectorItem.fn, { x: mathX, y: mathY });
							const q = this.safeEval(vectorItem.fn2, { x: mathX, y: mathY });
							if (p !== null && q !== null) {
								extra += `   F = (${this.formatValue(p)}, ${this.formatValue(q)})`;
							}
						}
						const pos = layout.imaginaryTicks
							? `w = ${formatComplex(mathX, mathY)}`
							: `(${mathX.toFixed(2)}, ${mathY.toFixed(2)})`;
						badge.setText(pos + extra);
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

	private parseLine(line: string, index: number, isDark: boolean, ctx: BlockContext): ParsedItem {
		const match = line.match(/^(.*?)(?:\s*\[([^\]]+)\])?\s*$/);
		const rawBody = (match?.[1] ?? line).trim();
		let bracketContent = match?.[2] ?? "";

		let explicitColor: string | undefined = undefined;
		let lineStyle: LineStyle = this.settings.defaultLineStyle;
		let lineStyleExplicit = false;
		let paramRange: [number, number] = [0, 2 * Math.PI];
		let label: string | undefined = undefined;
		let autoLabelRequested = false;
		let labelAtX: number | undefined = undefined;
		let complexStyle: ComplexStyle = this.settings.complexStyle;
		let fieldRequested = false;
		let unitArrows = false;
		let riemannRule: RiemannRule = "mid";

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
				const tRangeMatch = lower.match(/^(?:t|θ|theta)\s*:\s*(.+)\.\.(.+)$/);
				const atMatch = lower.match(/^at\s*:\s*(.+)$/);

				if (tRangeMatch) {
					const t0 = this.num(tRangeMatch[1], ctx, "start of the range");
					const t1 = this.num(tRangeMatch[2], ctx, "end of the range");
					if (t0 < t1) {
						paramRange = [t0, t1];
					}
				} else if (atMatch) {
					const ax = Number(this.cx(atMatch[1], ctx).evaluate());
					if (Number.isFinite(ax)) {
						labelAtX = ax;
						autoLabelRequested = true;
					}
				} else if (lower === "label") {
					autoLabelRequested = true;
				} else if (lower === "field") {
					fieldRequested = true;
				} else if (lower === "unit") {
					unitArrows = true;
				} else if (RIEMANN_RULES.has(lower)) {
					riemannRule = lower as RiemannRule;
				} else if (LINE_STYLES.has(lower)) {
					lineStyle = lower as LineStyle;
					lineStyleExplicit = true;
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
		const base: Omit<ParsedItem, "kind"> = {
			rawLabel: rawBody,
			color,
			lineStyle,
			lineStyleExplicit,
			explicitColor,
			colorIndex: index,
			label,
			labelAtX,
		};

		// --- Differential equations and planar systems -------------------------------------
		if (isOdeLine(rawBody)) {
			return this.parseOdeItem(rawBody, fieldRequested, base, ctx);
		}
		if (isPhaseLine(rawBody)) {
			return this.parsePhaseItem(rawBody, fieldRequested, base, ctx);
		}

		// --- d/dx(...), d^2/dx^2(...) ------------------------------------------------------------
		const ddx = rawBody.match(/^d\s*(\^?\s*2)?\s*\/\s*dx\s*(\^?\s*2)?\s*(\(.*\))$/i);
		if (ddx) {
			const inner = this.wholeCall(`f${ddx[3]}`);
			if (!inner) throw new Error("write d/dx(expression)");
			const order: 1 | 2 = ddx[1] || ddx[2] ? 2 : 1;
			const fn = this.derivativeFunction(inner.args, order, ctx);
			fn.evaluate({ x: 0.37 }); // surface unknown symbols
			return { ...base, kind: "function", fn };
		}

		// --- Named calls: area, tangent, taylor, riemann, field, contour, heatmap, grid ----------
		const call = this.wholeCall(rawBody);
		const callName = call?.name.toLowerCase();
		if (call && callName === "area") {
			const args = this.splitTopLevelArgs(call.args);
			if (args.length === 3) {
				const fn = this.cx(this.asFunctionOfX(args[0], ctx), ctx);
				const a = this.num(args[1], ctx, "integration bound");
				const b = this.num(args[2], ctx, "integration bound");
				return { ...base, kind: "area", fn, areaRange: [Math.min(a, b), Math.max(a, b)] };
			} else if (args.length === 4) {
				const fn = this.cx(this.asFunctionOfX(args[0], ctx), ctx);
				const fn2 = this.cx(this.asFunctionOfX(args[1], ctx), ctx);
				const a = this.num(args[2], ctx, "bound");
				const b = this.num(args[3], ctx, "bound");
				return { ...base, kind: "area", fn, fn2, areaRange: [Math.min(a, b), Math.max(a, b)] };
			}
			throw new Error("Use area(f(x), a, b) or area(f(x), g(x), a, b)");
		}
		if (call && callName === "tangent") {
			const args = this.splitTopLevelArgs(call.args);
			if (args.length !== 2) throw new Error("Use tangent(f(x), a)");
			const expr = this.asFunctionOfX(args[0], ctx);
			const a = this.num(args[1], ctx, "point");
			const f = this.cx(expr, ctx);
			const f0 = Number(f.evaluate({ x: a }));
			if (!Number.isFinite(f0)) throw new Error(`the function is not defined at x = ${a}`);
			const m = Number(this.derivativeFunction(expr, 1, ctx).evaluate({ x: a }));
			if (!Number.isFinite(m)) throw new Error(`the function is not differentiable at x = ${a}`);
			return {
				...base,
				kind: "function",
				fn: this.jsFunction((x) => f0 + m * (x - a)),
				markers: [{ x: a, y: f0 }],
			};
		}
		if (call && callName === "taylor") {
			const args = this.splitTopLevelArgs(call.args);
			if (args.length < 2 || args.length > 3) throw new Error("Use taylor(f(x), a, n)");
			const expr = this.asFunctionOfX(args[0], ctx);
			const a = this.num(args[1], ctx, "expansion point");
			const n = args.length === 3 ? this.num(args[2], ctx, "degree") : 3;
			if (!Number.isInteger(n) || n < 0 || n > 40) throw new Error("the degree must be a whole number from 0 to 40");
			const coeffs = this.taylorOf(expr, a, n, ctx);
			return {
				...base,
				kind: "function",
				fn: this.jsFunction((x) => evalPolynomial(coeffs, a, x)),
				markers: [{ x: a, y: coeffs[0] }],
			};
		}
		if (call && callName === "riemann") {
			const args = this.splitTopLevelArgs(call.args);
			if (args.length < 3 || args.length > 4) throw new Error("Use riemann(f(x), a, b, n)");
			const fn = this.cx(this.asFunctionOfX(args[0], ctx), ctx);
			const a = this.num(args[1], ctx, "start");
			const b = this.num(args[2], ctx, "end");
			const n = args.length === 4 ? this.num(args[3], ctx, "number of pieces") : 10;
			if (!(a < b)) throw new Error("the interval must have a < b");
			if (!Number.isInteger(n) || n < 1 || n > 2000) throw new Error("n must be a whole number from 1 to 2000");
			const { sum, pieces } = riemannSum((x) => this.safeEval(fn, { x }) ?? NaN, a, b, n, riemannRule);
			const ruleName = riemannRule === "mid" ? "midpoint" : riemannRule;
			return {
				...base,
				label: label ?? `${ruleName} sum ≈ ${Number.isFinite(sum) ? this.formatValue(sum) : "undefined"}`,
				kind: "riemann",
				fn,
				areaRange: [a, b],
				riemannRule,
				riemannN: n,
				riemannSum: sum,
				riemannPieces: pieces,
			};
		}
		if (call && callName === "field") {
			const args = this.splitTopLevelArgs(call.args);
			if (args.length !== 2) throw new Error("Use field(P(x, y), Q(x, y))");
			const fn = this.cx(args[0], ctx);
			const fn2 = this.cx(args[1], ctx);
			fn.evaluate({ x: 0.31, y: 0.47 });
			fn2.evaluate({ x: 0.31, y: 0.47 });
			return { ...base, kind: "vfield", fn, fn2, unitArrows };
		}
		if (call && (callName === "contour" || callName === "heatmap")) {
			const args = this.splitTopLevelArgs(call.args);
			if (args.length < 1) throw new Error(`Use ${callName}(f(x, y))`);
			const fn = this.cx(args[0], ctx);
			fn.evaluate({ x: 0.31, y: 0.47 });
			if (callName === "heatmap") {
				if (args.length > 1) throw new Error("Use heatmap(f(x, y))");
				return { ...base, kind: "heatmap", fn };
			}
			const levels = args.slice(1).map((l) => this.num(l, ctx, "contour level"));
			return { ...base, kind: "contour", fn, levels: levels.length ? levels : undefined };
		}
		if (call && callName === "grid") {
			const args = this.splitTopLevelArgs(call.args);
			if (![1, 5, 6].includes(args.length)) {
				throw new Error("Use grid(f(z)) or grid(f(z), xMin, xMax, yMin, yMax, lines)");
			}
			const fn = this.cx(args[0], ctx);
			fn.evaluate({ z: complex(0.37, 0.61) });
			let source: AxisBounds = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
			if (args.length >= 5) {
				const [x0, x1, y0, y1] = args.slice(1, 5).map((s) => this.num(s, ctx, "grid bound"));
				if (!(x0 < x1 && y0 < y1)) throw new Error("grid bounds must satisfy xMin < xMax and yMin < yMax");
				source = { xMin: x0, xMax: x1, yMin: y0, yMax: y1 };
			}
			const lines = args.length === 6 ? this.num(args[5], ctx, "number of lines") : 10;
			if (!Number.isInteger(lines) || lines < 1 || lines > 60) throw new Error("lines must be a whole number from 1 to 60");
			return {
				...base,
				kind: "cgrid",
				fn,
				gridSource: source,
				gridLines: lines,
				secondColor: this.resolveColor(undefined, index + 1, isDark),
			};
		}

		// --- Polar curves r = f(θ) ---------------------------------------------------------------
		const polar = rawBody.match(/^r\s*(?:\(\s*(?:θ|theta|t)\s*\))?\s*=\s*(.+)$/i);
		if (polar) {
			const rf = this.cx(polar[1].replace(/θ|\btheta\b/gi, "t"), ctx);
			const radius = (s?: Record<string, unknown>) => Number(rf.evaluate(s));
			const paramX = this.jsScopeFunction((s) => radius(s) * Math.cos(Number(s.t)));
			const paramY = this.jsScopeFunction((s) => radius(s) * Math.sin(Number(s.t)));
			paramX.evaluate({ t: paramRange[0] });
			return { ...base, kind: "parametric", paramX, paramY, paramRange };
		}

		// --- Points and parametric curves ------------------------------------------------------
		const pairMatch = rawBody.match(/^\((.+)\)$/);
		if (pairMatch) {
			const args = this.splitTopLevelArgs(pairMatch[1]);
			if (args.length === 2) {
				const hasParamT = /(?:^|[^a-zA-Z])t(?![a-zA-Z])/.test(args[0]) || /(?:^|[^a-zA-Z])t(?![a-zA-Z])/.test(args[1]);
				if (hasParamT) {
					const paramX = this.cx(args[0], ctx);
					const paramY = this.cx(args[1], ctx);
					paramX.evaluate({ t: paramRange[0] });
					paramY.evaluate({ t: paramRange[0] });
					return { ...base, kind: "parametric", paramX, paramY, paramRange };
				} else {
					const px = Number(this.cx(args[0], ctx).evaluate());
					const py = Number(this.cx(args[1], ctx).evaluate());
					if (!Number.isFinite(px) || !Number.isFinite(py)) {
						throw new Error("Invalid point coordinates");
					}
					return { ...base, kind: "point", point: { x: px, y: py } };
				}
			}
		}

		// --- Inequalities: shaded regions ---------------------------------------------------------
		const rel = this.splitRelation(rawBody);
		if (rel) {
			const fn = this.cx(`(${rel.lhs}) - (${rel.rhs})`, ctx);
			fn.evaluate({ x: 0.31, y: 0.47 });
			const strict = rel.op === "<" || rel.op === ">";
			return {
				...base,
				kind: "inequality",
				fn,
				relation: rel.op,
				lineStyle: lineStyleExplicit ? lineStyle : strict ? "dashed" : "solid",
			};
		}

		// --- Equations ---------------------------------------------------------------------------
		const eqParts = rawBody.split("=");
		let bodyExpr = rawBody;
		if (eqParts.length === 2) {
			const lhs = eqParts[0].trim();
			const rhs = eqParts[1].trim();
			const rhsHasY = USES_Y.test(rhs);
			const def = lhs.match(/^([A-Za-z][A-Za-z0-9_]*)\s*\(\s*([xz])\s*\)$/);
			if (/^x$/i.test(lhs) && !rhsHasY) {
				const vx = this.num(rhs, ctx, "vertical line value");
				return { ...base, kind: "vline", vlineX: vx };
			} else if (def && !rhsHasY) {
				this.registerFunction(def[1], def[2], rhs, ctx);
				bodyExpr = rhs;
			} else if ((lhs === "y" || lhs === "w") && !rhsHasY) {
				bodyExpr = rhs;
			} else {
				// Anything else with one "=" is an implicit curve F(x, y) = 0.
				const fn = this.cx(`(${lhs}) - (${rhs})`, ctx);
				fn.evaluate({ x: 0.31, y: 0.47 });
				return { ...base, kind: "implicit", fn };
			}
		} else if (eqParts.length > 2) {
			throw new Error("a line can contain only one '='");
		}

		const normalized = this.prepare(bodyExpr, ctx);
		const compiled = this.bindScope(compile(normalized), ctx);

		if (usesComplexVariable(normalized)) {
			// Probe once so typos and unknown symbols surface as line errors.
			// A pole at the probe point is fine; only thrown errors matter.
			compiled.evaluate({ z: complex(0.37, 0.61) });
			return { ...base, kind: "complex", fn: compiled, complexStyle };
		}

		compiled.evaluate({ x: 1 });
		return { ...base, kind: "function", fn: compiled };
	}

	// ---------------------------------------------------------------------------------------
	// Expression helpers: block scope, user functions, derivatives
	// ---------------------------------------------------------------------------------------

	/** Applies the block's prime notation (f'(x) → f__d(x)) and the usual shorthand rewriting. */
	private prepare(expr: string, ctx: BlockContext): string {
		return this.normalizeExpression(this.rewritePrimes(expr, ctx));
	}

	/** Compiles an expression for this block: it sees the block's parameters and user functions. */
	private cx(expr: string, ctx: BlockContext): EvalFunction {
		return this.bindScope(compile(this.prepare(expr, ctx)), ctx);
	}

	private bindScope(fn: EvalFunction, ctx: BlockContext): EvalFunction {
		return {
			evaluate: (s?: Record<string, unknown>) =>
				fn.evaluate({ ...SCOPE_OVERRIDES, ...ctx.scope, ...(s ?? {}) }),
		} as unknown as EvalFunction;
	}

	/** Wraps a JS function of x as an EvalFunction. */
	private jsFunction(f: (x: number) => number): EvalFunction {
		return this.jsScopeFunction((s) => f(Number(s.x)));
	}

	private jsScopeFunction(f: (s: Record<string, unknown>) => number): EvalFunction {
		return { evaluate: (s?: Record<string, unknown>) => f(s ?? {}) } as unknown as EvalFunction;
	}

	/** Evaluates a constant expression (bounds, initial values) in the block scope. */
	private num(expr: string, ctx: BlockContext, what: string): number {
		const v = Number(this.cx(expr, ctx).evaluate());
		if (!Number.isFinite(v)) throw new Error(`invalid ${what} "${expr}"`);
		return v;
	}

	/** `f` → `f(x)` when f is a user function, so tangent(f, 1) and tangent(f(x), 1) both work. */
	private asFunctionOfX(arg: string, ctx: BlockContext): string {
		const name = arg.trim();
		return /^[A-Za-z][A-Za-z0-9_]*$/.test(name) && ctx.defs.has(name) ? `${name}(x)` : arg;
	}

	/** If the whole string is one call `name(args)`, returns its parts. */
	private wholeCall(s: string): { name: string; args: string } | null {
		const m = s.match(/^([A-Za-z][A-Za-z0-9_]*)\s*\(/);
		if (!m || !s.endsWith(")")) return null;
		let depth = 0;
		for (let i = m[0].length - 1; i < s.length; i++) {
			if (s[i] === "(") depth++;
			else if (s[i] === ")") {
				depth--;
				if (depth === 0 && i !== s.length - 1) return null;
			}
		}
		return depth === 0 ? { name: m[1], args: s.slice(m[0].length, -1) } : null;
	}

	/** Splits `lhs < rhs` (also <=, >=, >, ≤, ≥). Returns null if there is no relation. */
	private splitRelation(s: string): { lhs: string; rhs: string; op: "<" | "<=" | ">" | ">=" } | null {
		const m = s.match(/^([^<>≤≥]+?)\s*(<=|>=|≤|≥|<|>)\s*([^<>≤≥]+)$/);
		if (!m) {
			if (/[<>≤≥]/.test(s)) throw new Error("use a single inequality like x^2 + y^2 < 4");
			return null;
		}
		const op = m[2] === "≤" ? "<=" : m[2] === "≥" ? ">=" : (m[2] as "<" | "<=" | ">" | ">=");
		return { lhs: m[1].trim(), rhs: m[3].trim(), op };
	}

	/** Registers `name(param) = body` so later lines can call name(...), name'(...), name''(...). */
	private registerFunction(name: string, param: string, body: string, ctx: BlockContext) {
		const prepared = this.prepare(body, ctx);
		const compiled = compile(prepared);
		ctx.defs.set(name, { param, body: parse(prepared) as unknown as ExprNode });
		ctx.scope[name] = (arg: unknown) =>
			compiled.evaluate({ ...SCOPE_OVERRIDES, ...ctx.scope, [param]: arg });
	}

	/** Rewrites f'(…) and f''(…) for user functions f into calls of derivative functions. */
	private rewritePrimes(expr: string, ctx: BlockContext): string {
		return expr.replace(
			/\b([A-Za-z][A-Za-z0-9_]*)\s*(''|′′|″|'|′)\s*\(/g,
			(_m, name: string, primes: string) => {
				const order: 1 | 2 = primes === "'" || primes === "′" ? 1 : 2;
				if (!ctx.defs.has(name)) {
					throw new Error(`${name}${"'".repeat(order)}: define ${name}(x) = ... in this block first`);
				}
				const key = `${name}__${order === 1 ? "d" : "dd"}`;
				if (!(key in ctx.scope)) {
					const deriv = this.derivativeFunction(`${name}(x)`, order, ctx);
					ctx.scope[key] = (arg: unknown) => {
						if (typeof arg !== "number") throw new Error(`${name}${"'".repeat(order)} needs a real argument`);
						return deriv.evaluate({ x: arg });
					};
				}
				return `${key}(`;
			}
		);
	}

	/**
	 * d^order/dx^order of an expression in x, evaluated pointwise with series arithmetic;
	 * falls back to finite differences for functions without series rules (gamma, zeta, ...).
	 */
	private derivativeFunction(expr: string, order: 1 | 2, ctx: BlockContext): EvalFunction {
		const prepared = this.prepare(expr, ctx);
		const node = parse(prepared) as unknown as ExprNode;
		const plain = this.bindScope(compile(prepared), ctx);
		const numeric = (x: number) =>
			numericDerivative((t) => Number(plain.evaluate({ x: t })), x, order);
		return this.jsFunction((x) => {
			try {
				return derivativeAt(node, "x", x, order, ctx);
			} catch (err) {
				if (err instanceof UnsupportedError) return numeric(x);
				throw err;
			}
		});
	}

	/** Taylor coefficients of an expression in x around a, with a Cauchy-integral fallback. */
	private taylorOf(expr: string, a: number, n: number, ctx: BlockContext): number[] {
		const prepared = this.prepare(expr, ctx);
		const node = parse(prepared) as unknown as ExprNode;
		try {
			return taylorCoefficients(node, "x", a, n, ctx);
		} catch (err) {
			if (err instanceof RangeError) {
				throw new Error(`no Taylor expansion at x = ${a} (${err.message})`);
			}
			if (!(err instanceof UnsupportedError)) throw err;
		}
		// Functions like gamma or zeta: use their complex values on a small circle around a.
		const plain = this.bindScope(compile(prepared), ctx);
		try {
			return cauchyCoefficients((re, im) => {
				try {
					return toComplexParts(plain.evaluate({ x: complex(re, im) }));
				} catch {
					return null;
				}
			}, a, n);
		} catch {
			throw new Error(`no Taylor expansion at x = ${a}: the function is not analytic there`);
		}
	}

	/** Parses `y' = f(x, y), y(a) = b, ...` or `y'' = f(x, y, y'), y(a) = b, y'(a) = c`. */
	private parseOdeItem(
		rawBody: string,
		fieldRequested: boolean,
		base: Omit<ParsedItem, "kind">,
		ctx: BlockContext
	): ParsedItem {
		const spec = parseOdeSpec(rawBody);
		if (!spec) throw new Error("not a differential equation");
		const fn = this.cx(spec.rhs, ctx);
		// Probe once so unknown symbols surface as line errors.
		fn.evaluate({ x: 0.31, y: 0.47, yp: 0.23 });
		if (spec.order === 1 && /\byp\b/.test(spec.rhs)) {
			throw new Error("y' appears on the right-hand side; did you mean y'' = ...?");
		}
		if (spec.order === 2 && fieldRequested) {
			throw new Error("[field] slope fields are only drawn for first-order equations y' = f(x, y)");
		}
		const starts = groupConditions(
			spec.order,
			spec.conditions.map((c) => ({
				deriv: c.deriv,
				at: this.num(c.at, ctx, "initial point"),
				value: this.num(c.value, ctx, "initial value"),
			}))
		);
		return {
			...base,
			kind: "ode",
			fn,
			odeOrder: spec.order,
			odeStarts: starts,
			// Without initial conditions a first-order equation is shown as its slope field.
			odeField: fieldRequested || starts.length === 0,
		};
	}

	/** Parses `x' = P(x, y), y' = Q(x, y), (x0, y0), ...`. */
	private parsePhaseItem(
		rawBody: string,
		fieldRequested: boolean,
		base: Omit<ParsedItem, "kind">,
		ctx: BlockContext
	): ParsedItem {
		const sys = parsePhaseSystem(this.splitTopLevelArgs(rawBody));
		if (!sys) throw new Error("write a system as x' = P(x, y), y' = Q(x, y), (x0, y0), ...");
		if (/(^|[^A-Za-z0-9_])t([^A-Za-z0-9_]|$)/.test(`${sys.p} ${sys.q}`)) {
			throw new Error("only autonomous systems (no t on the right-hand side) can be drawn as phase portraits");
		}
		const fn = this.cx(sys.p, ctx);
		const fn2 = this.cx(sys.q, ctx);
		fn.evaluate({ x: 0.31, y: 0.47 });
		fn2.evaluate({ x: 0.31, y: 0.47 });
		const starts = sys.rest.map((part) => {
			const m = part.match(/^\((.+)\)$/);
			const xy = m ? this.splitTopLevelArgs(m[1]) : [];
			if (xy.length !== 2) throw new Error(`"${part}" is not a starting point; write (x0, y0)`);
			return { x: this.num(xy[0], ctx, "starting point"), y: this.num(xy[1], ctx, "starting point") };
		});
		return {
			...base,
			kind: "phase",
			fn,
			fn2,
			phaseStarts: starts,
			odeField: fieldRequested || starts.length === 0,
			unitArrows: true,
		};
	}

	private odeRhs(fn: EvalFunction): OdeRhs {
		return (x, y, yp) => this.safeEval(fn, { x, y, yp }) ?? NaN;
	}

	/** Solves every initial condition of an ODE item across the x-range of `bounds`. */
	private solveOdeItem(item: ParsedItem, bounds: AxisBounds, steps = 2000): OdeCurve[] {
		if (!item.fn || !item.odeOrder || !item.odeStarts) return [];
		const rhs = this.odeRhs(item.fn);
		const ySpan = bounds.yMax - bounds.yMin;
		return item.odeStarts.map((start) =>
			solveOde(item.odeOrder as OdeOrder, rhs, start, {
				xMin: bounds.xMin,
				xMax: bounds.xMax,
				steps,
				yLo: bounds.yMin - 20 * ySpan,
				yHi: bounds.yMax + 20 * ySpan,
			})
		);
	}

	/** Short line segments with slope f(x, y) on a grid, as an SVG path. */
	private buildSlopeFieldPath(
		fn: EvalFunction,
		bounds: AxisBounds,
		plotHeight: number,
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): string {
		const cols = 28;
		const cell = PLOT_WIDTH / cols;
		const rows = Math.max(4, Math.round(plotHeight / cell));
		const cellY = plotHeight / rows;
		const half = Math.min(cell, cellY) * 0.36;
		// SVG units per math unit; y is flipped.
		const sx = PLOT_WIDTH / (bounds.xMax - bounds.xMin);
		const sy = plotHeight / (bounds.yMax - bounds.yMin);
		const rhs = this.odeRhs(fn);
		const parts: string[] = [];
		for (let i = 0; i < cols; i++) {
			const px = PLOT_LEFT + (i + 0.5) * cell;
			const x = bounds.xMin + (px - PLOT_LEFT) / sx;
			for (let j = 0; j < rows; j++) {
				const py = PLOT_TOP + (j + 0.5) * cellY;
				const y = bounds.yMax - (py - PLOT_TOP) / sy;
				const m = rhs(x, y, NaN);
				if (!Number.isFinite(m)) continue;
				let dx = sx;
				let dy = -m * sy;
				const len = Math.hypot(dx, dy);
				dx = (dx / len) * half;
				dy = (dy / len) * half;
				const cx = toSvgX(x);
				const cy = toSvgY(y);
				parts.push(
					`M ${(cx - dx).toFixed(1)} ${(cy - dy).toFixed(1)} L ${(cx + dx).toFixed(1)} ${(cy + dy).toFixed(1)}`
				);
			}
		}
		return parts.join(" ");
	}

	private curveToPath(
		curve: OdeCurve,
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): string {
		const parts: string[] = [];
		for (let i = 0; i < curve.xs.length; i++) {
			const cmd = i === 0 ? "M" : "L";
			parts.push(`${cmd} ${toSvgX(curve.xs[i]).toFixed(2)} ${toSvgY(curve.ys[i]).toFixed(2)}`);
		}
		return parts.join(" ");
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
		// 2x → 2*x, 3(x+1) → 3*(x+1); digits inside names (f2, x1) are left alone.
		s = s.replace(/(?<![A-Za-z_\d.])(\d+(?:\.\d+)?)(?=[a-zA-Z(])/g, "$1*");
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
			} else if (item.kind === "implicit" && item.fn) {
				// Find where the curve is on a coarse grid over [-50, 50]², so a circle of radius 8
				// is not cut off by the default ±5 window.
				const F = item.fn;
				const n = 100;
				const grid = sampleGrid((x, y) => this.safeEval(F, { x, y }) ?? NaN, -50, 50, -50, 50, n, n);
				const step = 100 / n;
				for (const line of marchingSquares(grid, 0)) {
					// Only closed curves (circles, ellipses); unbounded ones like y² = x³ - x
					// would otherwise stretch the window to the edge of the scan.
					const [a0, a1] = line[0];
					const [b0, b1] = line[line.length - 1];
					if (Math.hypot(a0 - b0, a1 - b1) > 1e-9) continue;
					for (const [gi, gj] of line) {
						interestX.push(-50 + gi * step);
						interestY.push(-50 + gj * step);
					}
				}
			} else if (item.kind === "riemann" && item.riemannPieces && item.areaRange) {
				interestX.push(...item.areaRange);
				for (const p of item.riemannPieces) {
					if (Math.abs(p.h0) <= 100) interestY.push(p.h0);
					if (Math.abs(p.h1) <= 100) interestY.push(p.h1);
				}
			} else if (item.kind === "phase" && item.phaseStarts) {
				for (const s of item.phaseStarts) {
					interestX.push(s.x);
					interestY.push(s.y);
				}
			} else if (item.kind === "ode" && item.odeStarts) {
				// Keep initial points and the turning points of each solution in view,
				// like extrema of ordinary functions; monotone blow-ups don't stretch the axes.
				for (const s of item.odeStarts) {
					interestX.push(s.x0);
					interestY.push(s.y0);
				}
				const curves = this.solveOdeItem(
					item,
					{ xMin, xMax, yMin: -100, yMax: 100 },
					600
				);
				for (const c of curves) {
					for (let i = 1; i < c.ys.length - 1; i++) {
						const d1 = c.ys[i] - c.ys[i - 1];
						const d2 = c.ys[i + 1] - c.ys[i];
						if (d1 * d2 < 0 && Math.abs(c.ys[i]) <= 80) interestY.push(c.ys[i]);
					}
				}
			} else if (item.kind === "function" && item.fn) {
				for (const m of item.markers ?? []) {
					interestX.push(m.x);
					interestY.push(m.y);
				}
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

	// ---------------------------------------------------------------------------------------
	// New plot kinds: sampling and drawing helpers
	// ---------------------------------------------------------------------------------------

	/** Short human-readable number: 6 significant digits, exponent form for very large/small values. */
	private formatValue(v: number): string {
		if (!Number.isFinite(v)) return String(v);
		const a = Math.abs(v);
		const s = a !== 0 && (a >= 1e6 || a < 1e-4) ? v.toExponential(3) : String(Number(v.toPrecision(6)));
		return s.replace(/^-/, "−");
	}

	/** Samples F(x, y) on a grid covering the window, at roughly `cells` cells across. */
	private sampleField(fn: EvalFunction, bounds: AxisBounds, plotHeight: number, cells: number) {
		const nx = cells;
		const ny = Math.max(8, Math.round((cells * plotHeight) / PLOT_WIDTH));
		const F = (x: number, y: number) => this.safeEval(fn, { x, y }) ?? NaN;
		const grid = sampleGrid(F, bounds.xMin, bounds.xMax, bounds.yMin, bounds.yMax, nx, ny);
		const dx = (bounds.xMax - bounds.xMin) / nx;
		const dy = (bounds.yMax - bounds.yMin) / ny;
		/** Level set F = level as polylines in plane coordinates. */
		const trace = (level: number): Array<Array<[number, number]>> =>
			marchingSquares(grid, level, (gi, gj) => F(bounds.xMin + gi * dx, bounds.yMin + gj * dy) - level).map(
				(line: Polyline) =>
					line.map(([gi, gj]) => [bounds.xMin + gi * dx, bounds.yMin + gj * dy] as [number, number])
			);
		return { grid, trace };
	}

	private polylinePath(
		pts: Array<[number, number]>,
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): string {
		return pts
			.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${toSvgX(x).toFixed(2)} ${toSvgY(y).toFixed(2)}`)
			.join(" ");
	}

	/** Path for arrows (shaft plus an open V head), in SVG coordinates. */
	private arrowsPath(
		arrows: Arrow[],
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): string {
		const parts: string[] = [];
		for (const a of arrows) {
			const x0 = toSvgX(a.x0);
			const y0 = toSvgY(a.y0);
			const x1 = toSvgX(a.x1);
			const y1 = toSvgY(a.y1);
			parts.push(`M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)}`);
			parts.push(this.arrowHead(x0, y0, x1, y1));
		}
		return parts.join(" ");
	}

	/** Open arrowhead at (x1, y1) pointing away from (x0, y0), SVG coordinates. */
	private arrowHead(x0: number, y0: number, x1: number, y1: number, maxSize = 7): string {
		const len = Math.hypot(x1 - x0, y1 - y0);
		if (len < 1e-9) return "";
		const size = Math.min(maxSize, 0.4 * len + 2);
		const ux = (x1 - x0) / len;
		const uy = (y1 - y0) / len;
		const ax = x1 - size * (ux * 0.87 - uy * 0.5);
		const ay = y1 - size * (uy * 0.87 + ux * 0.5);
		const bx = x1 - size * (ux * 0.87 + uy * 0.5);
		const by = y1 - size * (uy * 0.87 - ux * 0.5);
		return `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${bx.toFixed(1)} ${by.toFixed(1)}`;
	}

	private planeField(item: ParsedItem): PlaneField {
		const p = item.fn as EvalFunction;
		const q = item.fn2 as EvalFunction;
		return (x, y) => [this.safeEval(p, { x, y }) ?? NaN, this.safeEval(q, { x, y }) ?? NaN];
	}

	/** Cells across for arrow grids; rows follow from the plot's aspect ratio so cells are square. */
	private arrowGrid(plotHeight: number): { cols: number; rows: number } {
		const cols = 24;
		return { cols, rows: Math.max(4, Math.round((cols * plotHeight) / PLOT_WIDTH)) };
	}

	/** Images of grid lines Re z = c and Im z = c under f, as polylines in the w-plane. */
	private conformalGridLines(item: ParsedItem): {
		horizontal: Array<Array<[number, number] | null>>;
		vertical: Array<Array<[number, number] | null>>;
	} {
		const src = item.gridSource as AxisBounds;
		const n = item.gridLines ?? 10;
		const samples = 400;
		const fn = item.fn as EvalFunction;
		const at = (re: number, im: number): [number, number] | null => {
			const w = this.safeEvalComplex(fn, re, im);
			return w && Number.isFinite(w.re) && Number.isFinite(w.im) ? [w.re, w.im] : null;
		};
		const horizontal: Array<Array<[number, number] | null>> = [];
		const vertical: Array<Array<[number, number] | null>> = [];
		for (let k = 0; k <= n; k++) {
			const c = src.yMin + ((src.yMax - src.yMin) * k) / n;
			const line: Array<[number, number] | null> = [];
			for (let i = 0; i <= samples; i++) line.push(at(src.xMin + ((src.xMax - src.xMin) * i) / samples, c));
			horizontal.push(line);
			const d = src.xMin + ((src.xMax - src.xMin) * k) / n;
			const vline: Array<[number, number] | null> = [];
			for (let i = 0; i <= samples; i++) vline.push(at(d, src.yMin + ((src.yMax - src.yMin) * i) / samples));
			vertical.push(vline);
		}
		return { horizontal, vertical };
	}

	/** Path through sampled points with pen-ups at gaps and at jumps across branch cuts or poles. */
	private brokenPath(
		pts: Array<[number, number] | null>,
		bounds: AxisBounds,
		toSvgX: (mx: number) => number,
		toSvgY: (my: number) => number
	): string {
		const jump = 0.5 * Math.hypot(bounds.xMax - bounds.xMin, bounds.yMax - bounds.yMin);
		const parts: string[] = [];
		let prev: [number, number] | null = null;
		for (const p of pts) {
			if (!p) {
				prev = null;
				continue;
			}
			const pen = prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < jump ? "L" : "M";
			parts.push(`${pen} ${toSvgX(p[0]).toFixed(2)} ${toSvgY(p[1]).toFixed(2)}`);
			prev = p;
		}
		return parts.join(" ");
	}

	/** Window for blocks with conformal grids: the image of the grid, padded, clipped to |w| ≤ 50. */
	private computeGridBounds(items: ParsedItem[]): AxisBounds {
		const xs: number[] = [];
		const ys: number[] = [];
		for (const item of items) {
			if (item.kind === "cgrid") {
				const { horizontal, vertical } = this.conformalGridLines(item);
				for (const line of [...horizontal, ...vertical]) {
					for (const p of line) {
						if (p && Math.abs(p[0]) <= 50 && Math.abs(p[1]) <= 50) {
							xs.push(p[0]);
							ys.push(p[1]);
						}
					}
				}
			} else if (item.kind === "point" && item.point) {
				xs.push(item.point.x);
				ys.push(item.point.y);
			}
		}
		if (xs.length === 0) return { ...COMPLEX_DEFAULT_BOUNDS };
		let xMin = Math.min(...xs);
		let xMax = Math.max(...xs);
		let yMin = Math.min(...ys);
		let yMax = Math.max(...ys);
		const span = Math.max(xMax - xMin, yMax - yMin, 1e-6);
		const pad = 0.08 * span;
		xMin -= pad;
		xMax += pad;
		yMin -= pad;
		yMax += pad;
		// Keep the image from becoming a thin sliver: at least 1/3 as tall as wide.
		const minH = (xMax - xMin) / 3;
		if (yMax - yMin < minH) {
			const mid = (yMax + yMin) / 2;
			yMin = mid - minH / 2;
			yMax = mid + minH / 2;
		}
		return { xMin, xMax, yMin, yMax };
	}

	/** RGB of any CSS color, via a 1×1 canvas. */
	private cssColorToRgb(color: string): [number, number, number] {
		const canvas = document.createElement("canvas");
		canvas.width = 1;
		canvas.height = 1;
		try {
			const c = canvas.getContext("2d");
			if (!c) return [128, 128, 128];
			c.fillStyle = color;
			c.fillRect(0, 0, 1, 1);
			const d = c.getImageData(0, 0, 1, 1).data;
			return [d[0], d[1], d[2]];
		} catch {
			return [128, 128, 128];
		}
	}

	private rasterCache: Map<string, { url: string; lo?: number; hi?: number }> = new Map();

	/** Renders pixels into a cached PNG data URL. `pixel` returns RGBA or null (transparent). */
	private rasterImage(
		key: string,
		width: number,
		height: number,
		pixel: (col: number, row: number) => [number, number, number, number] | null,
		meta: { lo?: number; hi?: number } = {}
	): { url: string; lo?: number; hi?: number } | null {
		const cached = this.rasterCache.get(key);
		if (cached) return cached;
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		const c = canvas.getContext("2d");
		if (!c) return null;
		const image = c.createImageData(width, height);
		const data = image.data;
		for (let row = 0; row < height; row++) {
			for (let col = 0; col < width; col++) {
				const px = pixel(col, row);
				if (!px) continue;
				const o = (row * width + col) * 4;
				data[o] = px[0];
				data[o + 1] = px[1];
				data[o + 2] = px[2];
				data[o + 3] = px[3];
			}
		}
		c.putImageData(image, 0, 0);
		const entry = { url: canvas.toDataURL("image/png"), ...meta };
		if (this.rasterCache.size >= COMPLEX_CACHE_LIMIT) {
			const oldest = this.rasterCache.keys().next().value;
			if (oldest !== undefined) this.rasterCache.delete(oldest);
		}
		this.rasterCache.set(key, entry);
		return entry;
	}

	private rasterKey(kind: string, item: ParsedItem, bounds: AxisBounds, w: number, h: number, extra = ""): string {
		return [kind, item.rawLabel, item.ctxKey ?? "", item.color, bounds.xMin, bounds.xMax, bounds.yMin, bounds.yMax, w, h, this.settings.logIsBase10, extra].join("|");
	}

	/** Heatmap of F(x, y) with the viridis colormap over the 2nd–98th percentile of its values. */
	private renderHeatmap(item: ParsedItem, bounds: AxisBounds, w: number, h: number) {
		const key = this.rasterKey("heat", item, bounds, w, h);
		const cached = this.rasterCache.get(key);
		if (cached) return cached;
		const fn = item.fn as EvalFunction;
		const values = new Float64Array(w * h);
		for (let row = 0; row < h; row++) {
			const y = bounds.yMax - ((row + 0.5) / h) * (bounds.yMax - bounds.yMin);
			for (let col = 0; col < w; col++) {
				const x = bounds.xMin + ((col + 0.5) / w) * (bounds.xMax - bounds.xMin);
				values[row * w + col] = this.safeEval(fn, { x, y }) ?? NaN;
			}
		}
		const range = robustRange(values);
		if (!range) return null;
		const [lo, hi] = range;
		return this.rasterImage(
			key,
			w,
			h,
			(col, row) => {
				const v = values[row * w + col];
				if (!Number.isFinite(v)) return null;
				const [r, g, b] = viridis((v - lo) / (hi - lo));
				return [r, g, b, 255];
			},
			{ lo, hi }
		);
	}

	/** Translucent fill of the region where the inequality holds. */
	private renderRegion(item: ParsedItem, bounds: AxisBounds, w: number, h: number, isDark: boolean) {
		const key = this.rasterKey("region", item, bounds, w, h, String(isDark));
		const fn = item.fn as EvalFunction;
		const [r, g, b] = this.cssColorToRgb(item.color);
		const alpha = isDark ? 70 : 56;
		const rel = item.relation;
		return this.rasterImage(key, w, h, (col, row) => {
			const x = bounds.xMin + ((col + 0.5) / w) * (bounds.xMax - bounds.xMin);
			const y = bounds.yMax - ((row + 0.5) / h) * (bounds.yMax - bounds.yMin);
			const v = this.safeEval(fn, { x, y });
			if (v === null) return null;
			const inside = rel === "<" ? v < 0 : rel === "<=" ? v <= 0 : rel === ">" ? v > 0 : v >= 0;
			return inside ? [r, g, b, alpha] : null;
		});
	}

	private async copySvg(svg: SVGSVGElement) {
		try {
			await navigator.clipboard.writeText(new XMLSerializer().serializeToString(svg));
			new Notice("QuickPlot: SVG copied to the clipboard");
		} catch (err) {
			new Notice(`QuickPlot: could not copy SVG (${(err as Error).message})`);
		}
	}

	/** Rasterises the plot at 2× and copies it as a PNG, on the note's background color. */
	private async copyPng(svg: SVGSVGElement, svgHeight: number, isDark: boolean) {
		try {
			const source = new XMLSerializer().serializeToString(svg);
			const img = new Image();
			await new Promise<void>((resolve, reject) => {
				img.onload = () => resolve();
				img.onerror = () => reject(new Error("the SVG could not be rasterised"));
				img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
			});
			const scale = 2;
			const canvas = document.createElement("canvas");
			canvas.width = SVG_WIDTH * scale;
			canvas.height = svgHeight * scale;
			const c = canvas.getContext("2d");
			if (!c) throw new Error("no canvas");
			const bg =
				getComputedStyle(document.body).getPropertyValue("--background-primary").trim() ||
				(isDark ? "#1e1e1e" : "#ffffff");
			c.fillStyle = bg;
			c.fillRect(0, 0, canvas.width, canvas.height);
			c.drawImage(img, 0, 0, canvas.width, canvas.height);
			const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
			if (!blob) throw new Error("PNG encoding failed");
			await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
			new Notice("QuickPlot: PNG copied to the clipboard");
		} catch (err) {
			new Notice(`QuickPlot: could not copy PNG (${(err as Error).message})`);
		}
	}

	/**
	 * Draws implicit curves, inequality boundaries, contours, vector fields, phase portraits and
	 * conformal grids. Returns false for kinds handled elsewhere.
	 */
	private drawExtraItem(
		item: ParsedItem,
		group: SVGGElement,
		g: {
			ns: string;
			bounds: AxisBounds;
			plotHeight: number;
			toSvgX: (mx: number) => number;
			toSvgY: (my: number) => number;
			dashArray: string | null;
			haloColor: string;
		}
	): boolean {
		const { ns, bounds, plotHeight, toSvgX, toSvgY, haloColor } = g;
		const stroke = (d: string, width: number, opts: { dash?: string | null; opacity?: number; color?: string } = {}) => {
			if (!d) return null;
			const path = document.createElementNS(ns, "path");
			path.setAttribute("d", d);
			path.setAttribute("fill", "none");
			path.setAttribute("stroke", opts.color ?? item.color);
			path.setAttribute("stroke-width", String(width));
			path.setAttribute("stroke-linecap", "round");
			path.setAttribute("stroke-linejoin", "round");
			if (opts.dash) path.setAttribute("stroke-dasharray", opts.dash);
			if (opts.opacity !== undefined) path.setAttribute("stroke-opacity", String(opts.opacity));
			group.appendChild(path);
			return path;
		};
		const width = this.settings.strokeWidth;

		switch (item.kind) {
			case "implicit":
			case "inequality": {
				if (!item.fn) return true;
				const { trace } = this.sampleField(item.fn, bounds, plotHeight, 320);
				const lines = trace(0);
				const dash = this.getDashArray(item.lineStyle, width);
				stroke(
					lines.map((l) => this.polylinePath(l, toSvgX, toSvgY)).join(" "),
					item.kind === "inequality" ? width * 0.8 : width,
					{ dash }
				);
				// Label at the right-most point of the curve.
				let best: [number, number] | null = null;
				for (const l of lines) for (const p of l) if (!best || p[0] > best[0]) best = p;
				if (best) item.labelHint = { x: toSvgX(best[0]) - 10, y: toSvgY(best[1]) - 10, anchor: "end" };
				return true;
			}
			case "contour": {
				if (!item.fn) return true;
				const { grid, trace } = this.sampleField(item.fn, bounds, plotHeight, 200);
				const levels = item.levels ?? niceLevels(grid.values, 10);
				for (const level of levels) {
					const lines = trace(level);
					if (lines.length === 0) continue;
					stroke(lines.map((l) => this.polylinePath(l, toSvgX, toSvgY)).join(" "), 1.6, {
						dash: this.getDashArray(item.lineStyle, 1.6),
					});
					// Level label a third of the way along the longest piece (the middle of a symmetric
					// curve often sits on an axis, on top of the tick numbers).
					const longest = lines.reduce((a, b) => (b.length > a.length ? b : a));
					if (longest.length < 12) continue;
					const [lx, ly] = longest[Math.floor(longest.length / 3)];
					const text = document.createElementNS(ns, "text");
					text.setAttribute("x", toSvgX(lx).toFixed(1));
					text.setAttribute("y", (toSvgY(ly) + 5).toFixed(1));
					text.setAttribute("text-anchor", "middle");
					text.setAttribute("fill", item.color);
					text.setAttribute("stroke", haloColor);
					text.setAttribute("stroke-width", "4");
					text.setAttribute("paint-order", "stroke fill");
					text.setAttribute("font-family", TIKZ_FONT_FAMILY);
					text.setAttribute("font-size", "14");
					text.textContent = this.formatValue(level);
					group.appendChild(text);
				}
				return true;
			}
			case "heatmap":
				return true; // raster drawn underneath
			case "vfield": {
				if (!item.fn || !item.fn2) return true;
				const { cols, rows } = this.arrowGrid(plotHeight);
				const arrows = fieldArrows(this.planeField(item), bounds, cols, rows, item.unitArrows === true);
				stroke(this.arrowsPath(arrows, toSvgX, toSvgY), 1.7);
				return true;
			}
			case "phase": {
				if (!item.fn || !item.fn2) return true;
				const field = this.planeField(item);
				if (item.odeField) {
					const { cols, rows } = this.arrowGrid(plotHeight);
					const arrows = fieldArrows(field, bounds, cols, rows, true, 0.6);
					stroke(this.arrowsPath(arrows, toSvgX, toSvgY), 1.4, { opacity: 0.55 });
				}
				for (const s of item.phaseStarts ?? []) {
					const fwd = traceOrbit(field, s.x, s.y, 1, bounds, 0.003);
					const bwd = traceOrbit(field, s.x, s.y, -1, bounds, 0.003);
					const orbit = bwd.slice(1).reverse().concat(fwd);
					stroke(this.polylinePath(orbit, toSvgX, toSvgY), width, { dash: g.dashArray });
					// Arrowhead showing the direction of time, partway along the forward orbit.
					if (fwd.length > 8) {
						const k = Math.min(fwd.length - 2, Math.max(4, Math.floor(fwd.length * 0.35)));
						const [ax, ay] = fwd[k - 3];
						const [bx, by] = fwd[k];
						stroke(this.arrowHead(toSvgX(ax), toSvgY(ay), toSvgX(bx), toSvgY(by), 11), width);
					}
					const dot = document.createElementNS(ns, "circle");
					dot.setAttribute("cx", toSvgX(s.x).toFixed(1));
					dot.setAttribute("cy", toSvgY(s.y).toFixed(1));
					dot.setAttribute("r", String(width * 1.5));
					dot.setAttribute("fill", item.color);
					dot.setAttribute("stroke", haloColor);
					dot.setAttribute("stroke-width", "1.5");
					group.appendChild(dot);
				}
				return true;
			}
			case "cgrid": {
				if (!item.fn) return true;
				const { horizontal, vertical } = this.conformalGridLines(item);
				stroke(horizontal.map((l) => this.brokenPath(l, bounds, toSvgX, toSvgY)).join(" "), 1.6);
				stroke(vertical.map((l) => this.brokenPath(l, bounds, toSvgX, toSvgY)).join(" "), 1.6, {
					color: item.secondColor,
				});
				return true;
			}
			default:
				return false;
		}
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
		// "complexMode" styles axes for an opaque image underneath: domain colorings and heatmaps.
		const complexMode = complexItem !== null || items.some((it) => it.kind === "heatmap");
		const imaginaryAxis = complexItem !== null || layout.imaginaryTicks === true;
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

		// 0b. Heatmaps and inequality regions: raster images under the axes.
		const heatmaps: Array<{ item: ParsedItem; lo: number; hi: number }> = [];
		{
			const quality = Math.max(0.1, Math.min(1, this.settings.complexQuality || 0.5));
			const pw = Math.max(16, Math.round(PLOT_WIDTH * quality));
			const ph = Math.max(16, Math.round(plotHeight * quality));
			for (const item of items) {
				let entry: { url: string; lo?: number; hi?: number } | null = null;
				if (item.kind === "heatmap" && item.fn) entry = this.renderHeatmap(item, bounds, pw, ph);
				else if (item.kind === "inequality" && item.fn) {
					entry = this.renderRegion(item, bounds, pw, ph, isDark);
				}
				if (!entry) continue;
				const img = document.createElementNS(ns, "image");
				img.setAttribute("x", String(PLOT_LEFT));
				img.setAttribute("y", String(PLOT_TOP));
				img.setAttribute("width", String(PLOT_WIDTH));
				img.setAttribute("height", String(plotHeight));
				img.setAttribute("preserveAspectRatio", "none");
				img.setAttribute("href", entry.url);
				// Crisp edges for regions; smooth for heatmaps.
				if (item.kind === "inequality") img.setAttribute("image-rendering", "optimizeSpeed");
				svg.appendChild(img);
				if (item.kind === "heatmap" && entry.lo !== undefined && entry.hi !== undefined) {
					heatmaps.push({ item, lo: entry.lo, hi: entry.hi });
				}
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
			const yStep = imaginaryAxis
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
			} else if (item.kind === "riemann" && item.riemannPieces) {
				const base0 = toSvgY(0);
				const d = item.riemannPieces
					.map(
						(p) =>
							`M ${toSvgX(p.x0).toFixed(2)} ${base0.toFixed(2)} L ${toSvgX(p.x0).toFixed(2)} ${toSvgY(p.h0).toFixed(2)} ` +
							`L ${toSvgX(p.x1).toFixed(2)} ${toSvgY(p.h1).toFixed(2)} L ${toSvgX(p.x1).toFixed(2)} ${base0.toFixed(2)} Z`
					)
					.join(" ");
				const rects = document.createElementNS(ns, "path");
				rects.setAttribute("d", d);
				rects.setAttribute("fill", item.color);
				rects.setAttribute("fill-opacity", isDark ? "0.24" : "0.18");
				rects.setAttribute("stroke", item.color);
				rects.setAttribute("stroke-width", "1.3");
				rects.setAttribute("stroke-linejoin", "round");
				areaGroup.appendChild(rects);
				// Label above the tallest piece near the middle.
				const mid = item.riemannPieces[Math.floor(item.riemannPieces.length / 2)];
				if (mid) {
					const top = Math.max(mid.h0, mid.h1, 0);
					item.labelHint = {
						x: toSvgX((mid.x0 + mid.x1) / 2),
						y: toSvgY(top) - 10,
						anchor: "middle",
					};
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
			label.textContent = imaginaryAxis ? formatImaginaryTick(tick) : this.formatTickLabel(tick);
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

			if (
				this.drawExtraItem(item, plotGroup, {
					ns,
					bounds,
					plotHeight,
					toSvgX,
					toSvgY,
					dashArray,
					haloColor,
				})
			) {
				// drawn by drawExtraItem
			} else if (item.kind === "ode" && item.fn) {
				if (item.odeField) {
					const field = document.createElementNS(ns, "path");
					field.setAttribute(
						"d",
						this.buildSlopeFieldPath(item.fn, bounds, plotHeight, toSvgX, toSvgY)
					);
					field.setAttribute("fill", "none");
					field.setAttribute("stroke", item.color);
					field.setAttribute("stroke-width", "1.5");
					field.setAttribute("stroke-opacity", "0.55");
					field.setAttribute("stroke-linecap", "round");
					field.classList.add("qp-slope-field");
					plotGroup.appendChild(field);
				}
				item.odeCurves = this.solveOdeItem(item, bounds);
				for (const curve of item.odeCurves) {
					if (curve.xs.length < 2) continue;
					const path = document.createElementNS(ns, "path");
					path.setAttribute("d", this.curveToPath(curve, toSvgX, toSvgY));
					path.setAttribute("fill", "none");
					path.setAttribute("stroke", item.color);
					path.setAttribute("stroke-width", String(this.settings.strokeWidth));
					path.setAttribute("stroke-linecap", "round");
					path.setAttribute("stroke-linejoin", "round");
					if (dashArray) path.setAttribute("stroke-dasharray", dashArray);
					plotGroup.appendChild(path);
				}
				// Mark each initial point.
				for (const s of item.odeStarts ?? []) {
					const dot = document.createElementNS(ns, "circle");
					dot.setAttribute("cx", toSvgX(s.x0).toFixed(1));
					dot.setAttribute("cy", toSvgY(s.y0).toFixed(1));
					dot.setAttribute("r", String(this.settings.strokeWidth * 1.5));
					dot.setAttribute("fill", item.color);
					dot.setAttribute("stroke", haloColor);
					dot.setAttribute("stroke-width", "1.5");
					plotGroup.appendChild(dot);
				}
			} else if (item.kind === "function" && item.fn) {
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

		// Marker dots (tangent points, Taylor centres).
		for (const item of items) {
			for (const m of item.markers ?? []) {
				const dot = document.createElementNS(ns, "circle");
				dot.setAttribute("cx", toSvgX(m.x).toFixed(1));
				dot.setAttribute("cy", toSvgY(m.y).toFixed(1));
				dot.setAttribute("r", String(this.settings.strokeWidth * 1.5));
				dot.setAttribute("fill", item.color);
				dot.setAttribute("stroke", haloColor);
				dot.setAttribute("stroke-width", "1.5");
				plotGroup.appendChild(dot);
			}
		}

		svg.appendChild(plotGroup);

		// Color bar for the first heatmap: viridis gradient with its value range.
		if (heatmaps.length > 0) {
			const { lo, hi } = heatmaps[0];
			const gradId = `qp-viridis-${Math.random().toString(36).slice(2, 9)}`;
			const grad = document.createElementNS(ns, "linearGradient");
			grad.setAttribute("id", gradId);
			grad.setAttribute("x1", "0");
			grad.setAttribute("y1", "1");
			grad.setAttribute("x2", "0");
			grad.setAttribute("y2", "0");
			for (let k = 0; k <= 8; k++) {
				const [r, g, b] = viridis(k / 8);
				const stop = document.createElementNS(ns, "stop");
				stop.setAttribute("offset", String(k / 8));
				stop.setAttribute("stop-color", `rgb(${r}, ${g}, ${b})`);
				grad.appendChild(stop);
			}
			defs.appendChild(grad);
			const barH = Math.min(140, plotHeight - 40);
			const barX = PLOT_RIGHT - 30;
			const barY = PLOT_TOP + 14;
			const bar = document.createElementNS(ns, "rect");
			bar.setAttribute("x", String(barX));
			bar.setAttribute("y", String(barY));
			bar.setAttribute("width", "12");
			bar.setAttribute("height", String(barH));
			bar.setAttribute("fill", `url(#${gradId})`);
			bar.setAttribute("stroke", haloColor);
			bar.setAttribute("stroke-width", "1.5");
			svg.appendChild(bar);
			for (const [val, y] of [
				[hi, barY + 6],
				[lo, barY + barH],
			] as Array<[number, number]>) {
				const t = document.createElementNS(ns, "text");
				t.setAttribute("x", String(barX - 6));
				t.setAttribute("y", String(y));
				t.setAttribute("text-anchor", "end");
				t.setAttribute("fill", axisColor);
				t.setAttribute("font-family", TIKZ_FONT_FAMILY);
				t.setAttribute("font-size", "15");
				t.setAttribute("stroke", haloColor);
				t.setAttribute("stroke-width", "4");
				t.setAttribute("paint-order", "stroke fill");
				t.textContent = this.formatValue(val);
				svg.appendChild(t);
			}
		}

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

		if (item.labelHint) return item.labelHint;

		if (item.kind === "function" && item.markers?.length && item.labelAtX === undefined) {
			// Tangents and Taylor polynomials: label near their marked point.
			const m = item.markers[0];
			return { x: toSvgX(m.x) + 10, y: toSvgY(m.y) - 12, anchor: "start" };
		}

		if (item.kind === "ode") {
			// Label the first solution near the right edge, or the field's centre if there is none.
			const curve = item.odeCurves?.find((c) => c.xs.length > 1);
			if (!curve) {
				return { x: PLOT_LEFT + PLOT_WIDTH / 2, y: PLOT_TOP + 24, anchor: "middle" };
			}
			const yLow = bounds.yMin + ySpan * 0.1;
			const yHigh = bounds.yMax - ySpan * 0.1;
			const xLimit = item.labelAtX ?? bounds.xMax - xSpan * 0.06;
			for (let i = curve.xs.length - 1; i >= 0; i--) {
				const x = curve.xs[i];
				const y = curve.ys[i];
				if (x > xLimit || y < yLow || y > yHigh) continue;
				const sx = toSvgX(x);
				const nearRightEdge = sx > PLOT_RIGHT - 100;
				return { x: nearRightEdge ? sx - 10 : sx + 8, y: toSvgY(y) - 8, anchor: nearRightEdge ? "end" : "start" };
			}
			return null;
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
			.setName("Show export buttons")
			.setDesc("Adds Copy SVG and Copy PNG buttons to the toolbar that appears when hovering over a graph.")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showExportButtons)
					.onChange(async (value) => {
						this.plugin.settings.showExportButtons = value;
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