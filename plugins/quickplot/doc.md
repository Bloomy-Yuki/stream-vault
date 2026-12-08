# Plot MD reference

Every line type, function and option of the Plot MD plugin, with all arguments. For pictures and longer explanations see [`README.md`](README.md); [`examples.md`](examples.md) has a test block for each feature.

A plot is a `plot` code block with one item per line:

````
```plot
range: [-5, 5, -3, 3]
f(x) = x^3 - 3x ["f"]
roots(f) [red]
```
````

Notation used below:

- `f` stands for an expression in `x` (`x^2 sin(x)`) or the name of a function defined in the block (`f`, as in `f(x) = ...`).
- `a`, `b`, `n`, … are numbers or constant expressions (`2pi`, `sqrt(2)`, a parameter `k`).
- `[...]` at the end of a line holds modifiers (see [Modifiers](#modifiers)). Square brackets in a signature below mean "optional".

---

## 1. Block options

One option per line, anywhere in the block. Options are not drawn.

| Option | Arguments | Effect |
| :--- | :--- | :--- |
| `range: [xMin, xMax, yMin, yMax]` | four plain numbers, `xMin < xMax`, `yMin < yMax` | Fixes the window. Without it the window is `[-15, 15] × [-5, 5]`, expanded to show extrema, points and areas. |
| `height: n` | number 120–2000 (`px` optional) | Graph height in SVG units (the graph is 1000 wide; default 320). Also labels the y-axis. |
| `aspect: equal` | `equal` (or `1`), `auto` | Same scale on both axes. The height follows from the range (160–920); if that is out of bounds, the window is widened. Not with log axes. |
| `ticks: pi` | `pi` / `π`, or `auto` | x-ticks at multiples of π (π/4, π/2, π, 2π, … depending on the range). |
| `xticks: pi` | same | Same as `ticks:`. |
| `yticks: pi` | same | y-ticks at multiples of π. |
| `log: x` / `log: y` / `log: xy` | `x`, `y`, `xy` (`yx`, `both`); `scale:` is a synonym | Logarithmic axes with decade ticks. Ranges must be positive. Not with implicit curves, regions, contours, heatmaps, vector fields, phase portraits or slope fields. |
| `xlabel: text` | any text, may contain `$...$` | Name at the right end of the x-axis. |
| `ylabel: text` | any text, may contain `$...$` | Name at the top of the y-axis. |
| `title: text` | any text, may contain `$...$` | Heading above the graph. |
| `axes: off` | `off` (`none`), `x`, `y`, `on` (`axis:` is a synonym) | Hides both axes, or keeps only the x- or y-axis: line, arrow, ticks, numbers, and its `xlabel`/`ylabel`. Hover readout, color bars and point labels stay. |
| `grid: off` | `off`, `on` | Hides the grid lines. Not to be confused with `grid(f)` for conformal maps. |

Comments: a line starting with `//` or `#`, or a trailing `// ...` after an item. Blank lines are ignored.

---

## 2. Expressions

Expressions use [mathjs](https://mathjs.org/docs/reference/functions.html) syntax, with these conveniences:

| You write | Means |
| :--- | :--- |
| `2x`, `3(x+1)`, `(x+1)(x-1)` | implicit multiplication |
| `sinx`, `cosx`, `sqrtx`, `expx`, `lnx`, … | `sin(x)`, … (also with `t` and `z`) |
| `sin^2(x)` | `(sin(x))^2` (all trig, hyperbolic, `ln`, `log`) |
| `|x - 1|` | `abs(x - 1)` |
| `ln(x)` | natural log |
| `log(x)` | natural log, or base 10 if **Interpret log(x) as base-10** is on in the settings |
| `pi`, `e`, `i`, `tau`, `phi` | constants |

### Functions available in expressions

All mathjs functions work. The most useful ones:

| Group | Functions |
| :--- | :--- |
| Powers, roots, logs | `sqrt(x)`, `cbrt(x)`, `nthRoot(x, n)`, `exp(x)`, `log(x)`, `log(x, base)`, `log10(x)`, `log2(x)`, `pow(x, y)` |
| Trigonometric | `sin`, `cos`, `tan`, `sec`, `csc`, `cot`, `asin`, `acos`, `atan`, `atan2(y, x)`, `asec`, `acsc`, `acot` |
| Hyperbolic | `sinh`, `cosh`, `tanh`, `sech`, `csch`, `coth`, `asinh`, `acosh`, `atanh` |
| Rounding, pieces | `abs`, `sign`, `floor`, `ceil`, `round`, `fix`, `mod(x, m)`, `max(a, b, …)`, `min(a, b, …)` |
| Special functions | `gamma(x)`, `lgamma(x)`, `factorial(n)`, `zeta(s)` (fast, real and complex), `erf(x)` (real and complex), `beta(a, b)` (real and complex) |
| Orthogonal polynomials | `laguerre(k, x)`, `laguerre(k, α, x)` (generalized Laguerre $L_k^{(\alpha)}$), `legendre(l, x)`, `legendre(l, m, x)` (associated Legendre $P_l^m$ with the Condon–Shortley phase; $0$ for $\lvert m\rvert > l$, undefined outside $[-1, 1]$), `hermite(n, x)` (physicists' $H_n$). Degrees must be whole numbers $\ge 0$. |
| Complex numbers | `re(z)`, `im(z)`, `arg(z)`, `abs(z)`, `conj(z)` |
| Logic (for conditions) | `<`, `<=`, `>`, `>=`, `==`, `!=`, `and`, `or`, `not`, `cond ? a : b`; chains like `0 <= x < 1` |

Points where a function is undefined (`sqrt(-1)` for real plots, `1/0`) are left out of the curve.

---

## 3. Functions of x

| Line | Draws |
| :--- | :--- |
| `expr` | the graph $y = \text{expr}$ |
| `y = expr` | same |
| `name(x) = expr` | the graph, and defines `name` for the rest of the block (any name: `f`, `g2`, `speed`) |
| `x = a` | vertical line at $x = a$ (`a` must not contain `y`) |

A defined function can be called anywhere later: `f(x - 1)`, `f(x)^2`, `tangent(f, 1)`, and so on.

### Derivatives

| Line | Draws |
| :--- | :--- |
| `f'(x)` | first derivative of a defined function `f` (also `f′(x)`) |
| `f''(x)` | second derivative (also `f″(x)`, `f′′(x)`) |
| `d/dx(expr)` | derivative of an expression without naming it |
| `d^2/dx^2(expr)` | second derivative (`d2/dx2(...)` also works) |

`f'` and `f''` can be used inside expressions: `f(x) - x f'(x)`. Derivatives are exact up to rounding (power-series arithmetic). For `gamma`, `zeta`, `erf`, `beta` and piecewise functions they use finite differences. At kinks (`abs` at 0) the derivative is undefined.

### Piecewise functions

```
{cond1: expr1, cond2: expr2, ..., otherwise}
```

| Part | Notes |
| :--- | :--- |
| `cond: expr` | used where `cond` is true; the first true condition wins |
| `otherwise` | last piece without a condition (or `else: expr`, `otherwise: expr`); optional; without it the function is undefined where no condition holds |

Conditions may be chained (`0 <= x < 2`) and use `and`, `or`, `==`, `!=`, `≤`, `≥`. A piecewise part can be part of a larger expression (`2 {x < 0: 1, -1}`) or a definition (`f(x) = {...}`). Pieces may also use `y` and `t` where the line has them: `heatmap({y < 0: x^2, y^2})`, `x^2 + {y > 0: y, 0} = 1`, `(t, {t < 3: t, 1})`. Conditions on a slider parameter switch between whole formulas: `{k == 1: ..., k == 2: ..., ...}`.

### Discontinuities (automatic)

Every plain function, defined function and piecewise function is checked for discontinuities in the window:

| Kind | Shown as |
| :--- | :--- |
| vertical asymptote (pole) | faint dashed vertical line |
| jump | curve broken; filled dot at the value, open dot at the other one-sided limit |
| hole (undefined, limit exists) | open dot |
| removable point (defined, but ≠ limit) | open dot at the limit, filled dot at the value |

Off with the setting **Mark discontinuities**. With more than 60 in the window, none are marked.

---

## 4. Calculus helpers

| Line | Arguments | Draws |
| :--- | :--- | :--- |
| `tangent(f, a)` | `f`: expression or name; `a`: point | tangent line at $x = a$, with a dot at $(a, f(a))$. Error if $f$ is not differentiable there. |
| `taylor(f, a, n)` | `a`: centre; `n`: degree, whole number 0–40 (default 3) | Taylor polynomial of degree `n` around `a`, with a dot at the centre. |
| `riemann(f, a, b, n) [rule]` | `a < b`; `n`: number of pieces, 1–2000 (default 10); `rule`: modifier, see below | `n` rectangles (or trapezoids) and a label with the value of the sum. |
| `integral(f, a)` | `a`: lower bound | the antiderivative $F(x) = \int_a^x f(t)\,dt$, with a dot at $(a, 0)$. |
| `integral(f, a, b)` | bounds in any order | the shaded area between $f$ and the x-axis, labelled `∫ ≈ value`. |
| `area(f, a, b)` | bounds in any order | shaded area between $f$ and the x-axis, no label. |
| `area(f, g, a, b)` | two functions, two bounds | shaded area between $f$ and $g$. |

Riemann rules (modifier in brackets): `left`, `right`, `mid` (default), `trapezoid`, `lower`, `upper` (Darboux sums: minimum / maximum on each piece).

Taylor: functions without a series rule (`gamma`, `zeta`, `erf`, `beta`) use the Cauchy integral formula on a circle of radius ½ around `a`, which is only correct if the function is analytic on that disc.

### Points of a function

These mark points with their coordinates; they don't draw the function itself.

| Line | Arguments | Marks |
| :--- | :--- | :--- |
| `roots(f)` | one function | zeros, including double zeros (`zeros(f)` is the same) |
| `extrema(f)` | one function | local maxima and minima, including kinks |
| `inflections(f)` | one function | points where $f''$ changes sign |
| `intersect(f, g)` | two functions | points where the graphs cross or touch |

Only points inside the window are shown. Coordinates are shown with 4 significant digits; they are hidden with more than 12 points or with `[nolabel]`.

---

## 5. Points, curves and regions

| Line | Arguments | Draws |
| :--- | :--- | :--- |
| `(a, b)` | two constants | a point |
| `(x(t), y(t))` | two expressions in `t` | a parametric curve for $t \in [0, 2\pi]$; change with `[t: t0..t1]` |
| `r = expr` | expression in `θ` (or `theta`, `t`) | a polar curve for $\theta \in [0, 2\pi]$; change with `[θ: a..b]` or `[t: a..b]`; also `r(θ) = expr` |
| `lhs = rhs` | any equation in `x` and `y` that is not `y = f(x)` or `x = a` | implicit curve, e.g. `x^2 + y^2 = 4`, `x = y^2` |
| `lhs < rhs` | also `<=`, `>`, `>=`, `≤`, `≥` | shaded region where it holds; edge dashed for `<`, `>`, solid for `<=`, `>=`; only one relation per line |

---

## 6. Differential equations

### First order

```
y' = f(x, y), y(a) = b, y(a2) = b2, ...
```

- Also `dy/dx = ...` and `y′ = ...`.
- Each `y(a) = b` gives one solution curve through $(a, b)$, solved forwards and backwards across the window (RK4).
- Without initial conditions, the slope field is drawn. `[field]` adds the slope field to the curves.
- Curves stop where the solution blows up.

### Second order

```
y'' = f(x, y, y'), y(a) = b, y'(a) = c, ...
```

- Also `d^2y/dx^2 = ...` and `y″ = ...`. Use `y'` (or `dy/dx`) on the right for the first derivative.
- Every curve needs both `y(a) = b` and `y'(a) = c` at the same `a`; the n-th `y(...)` pairs with the n-th `y'(...)`.
- `[field]` is not allowed for second order.

### Planar systems (phase portraits)

```
x' = P(x, y), y' = Q(x, y), (x0, y0), (x1, y1), ...
```

- Also `dx/dt = ..., dy/dt = ...`.
- Each starting point gives one orbit, with an arrowhead showing the direction of time.
- Without starting points, the direction field is drawn; `[field]` adds it to orbits.
- Only autonomous systems: no `t` on the right-hand sides.

### Vector fields

| Line | Arguments | Draws |
| :--- | :--- | :--- |
| `field(P, Q)` | two expressions in `x`, `y` | arrows of $F(x, y) = (P, Q)$, length proportional to $\lvert F\rvert$; `[unit]` for equal lengths |

---

## 7. Functions of two variables

| Line | Arguments | Draws |
| :--- | :--- | :--- |
| `contour(f)` | expression in `x`, `y` | about 10 labelled level curves |
| `contour(f, c1, c2, ...)` | any number of levels | the level curves $f = c_1, c_2, \dots$ |
| `heatmap(f)` | expression in `x`, `y` | colors by value (viridis), with a color bar over the 2nd–98th percentile |

Hover shows $f(x, y)$ (contours, heatmaps) or $F = (P, Q)$ (fields, phase portraits).

---

## 8. Complex functions

| Line | Arguments | Draws |
| :--- | :--- | :--- |
| `expr` using `z` | expression in `z` | domain coloring of $f(z)$ (hue = argument, brightness = modulus); one per block; window `[-3, 3] × [-2i, 2i]` with equal scales by default |
| `w = expr` | same | same |
| `grid(f)` | expression in `z` | image of the grid of $[-1, 1] \times [-i, i]$ under $f$ (lines $\operatorname{Im} z = c$ in the first color, $\operatorname{Re} z = c$ in the second), with equal axis scales |
| `grid(f, xMin, xMax, yMin, yMax)` | source rectangle | same, for that rectangle |
| `grid(f, xMin, xMax, yMin, yMax, n)` | `n`: lines per direction, 1–60 (default 10) | same, with `n` lines |

Domain coloring styles (modifier): `bands` (default, set in the settings), `plain`, `phase`. Points and parametric curves can be drawn on top of a domain coloring. Use `i` for the imaginary unit (`z^2 + 1`, `3i z`).

---

## 9. Parameters and sliders

```
name = value [slider: min..max, step: s, play, duration: s, bounce]
```

| Part | Notes |
| :--- | :--- |
| `name` | any identifier except `x`, `y`, `z`, `t`, `r`, `w`, `e`, `i`, `pi`, `theta`, `phi`, `range`, `height` |
| `value` | constant expression; may use other parameters (`b = 2a`) |
| `slider` | adds a slider above the plot; without a range it spans `value ± 5` (at least `0..1`) |
| `slider: min..max` | slider range; bounds may be expressions (`0..2pi`) |
| `step: s` | slider step; default is about 1/200 of the range |
| `play` | adds a ▶/⏸ button that sweeps the value from min to max and starts over |
| `duration: s` | seconds per sweep (default 5; `s` suffix optional); implies `play` (`play: s` is the same) |
| `bounce` | sweeps back and forth instead of starting over; implies `play` |

Example: `a = 0 [slider: 0..2pi, play, duration: 8s]`. The animation runs only while the note is open and stops when the block is re-rendered. Dragging the slider while playing continues from there.

Parameters work in every expression, curve range (`t: 0..a`), initial condition, and argument (`taylor(f, 0, n)`, `riemann(f, 0, b, n)`, `grid(...)`). Whole-number arguments (Taylor degree, Riemann pieces, grid lines) need a slider with `step: 1`. `range:` and `height:` take plain numbers only.

---

## Modifiers

Put them in brackets at the end of a line, comma-separated, in any order: `x^2 [red, dashed, "f(x)"]`.

| Modifier | Values | Applies to |
| :--- | :--- | :--- |
| color | `red`, `cyan`, `purple`, `violet`, `blue`, `green`, `orange`, `amber`, `yellow`, `pink`, `teal`, `white`, `black`, `gray`/`grey`, `#hex`, `rgb(...)`, `hsl(...)` | everything |
| line style | `solid`, `dashed`, `dotted`, `dashdot` | curves, lines, region edges, contours |
| `"text"` | label text; `$...$` parts are rendered as LaTeX; `\$` for a literal dollar | everything |
| `label` | uses the line itself as the label | everything |
| `at: a` | puts the label at $x = a$ | functions, ODE curves |
| `nolabel` | hides coordinates | `roots`, `extrema`, `inflections`, `intersect` |
| `t: a..b`, `θ: a..b`, `theta: a..b` | parameter range | parametric and polar curves |
| `field` | adds a slope or direction field | `y' = ...`, `x' = ..., y' = ...` |
| `unit` | equal-length arrows | `field(P, Q)` |
| `left`, `right`, `mid`, `trapezoid`, `lower`, `upper` | Riemann rule | `riemann(...)` |
| `bands`, `plain`, `phase` | domain coloring style | complex functions |
| `slider`, `slider: a..b`, `step: s` | slider | parameter lines |
| `play`, `duration: s`, `bounce` | slider animation | parameter lines |

Without a color, lines take the palette colors in order (set in the settings for dark and light mode).

---

## Settings

| Setting | Default | Effect |
| :--- | :--- | :--- |
| Theme mode | auto | dark, light or follow Obsidian |
| Auto-expand axes for extrema & points | on | grow the default window to show extrema, points and areas |
| Dark mode color order / Light mode color order | 6 colors each | color order for lines without a color |
| Default line style | solid | style of lines without a style modifier |
| Curve thickness (px) | 2.6 | line width |
| Code block keyword | `plot` | name of the code block |
| Interpret log(x) as base-10 | off | makes `log(x)` base 10 |
| Complex plot style | bands | default domain coloring style |
| Complex plot resolution | 0.5 | pixels per SVG unit for domain colorings, heatmaps and regions |
| Show legend below graph | off | legend below the graph |
| Show hover coordinates | on | live coordinates under the cursor |
| Mark discontinuities | on | asymptote lines and jump/hole dots |
| Show export buttons | on | **Copy SVG** / **Copy PNG** on hover (math labels are exported as plain text) |
| Max graph width (px) | 0 (full width) | width cap in pixels |

The default window `[-15, 15] × [-5, 5]` has no control in the settings tab; it can only be changed in the plugin's `data.json` (`defaultXMin`, `defaultXMax`, `defaultYMin`, `defaultYMax`).
