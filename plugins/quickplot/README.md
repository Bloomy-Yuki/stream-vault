<h1 align="center">Plot MD</h1>

<p align="center">Math plots in Obsidian from plain formulas. Type an expression in a <code>plot</code> code block and get a clean vector graph.</p>

Plot MD draws functions, points, areas, parametric and polar curves, implicit curves, differential equations, vector fields, heatmaps and complex functions. It adds calculus tools, sliders with animation, LaTeX labels and export to SVG or PNG. It works on desktop and mobile.

Plot MD is a fork of [QuickPlot](https://github.com/pensaci/obsidian-quickplot) by pensaci.
![4d hydrogen orbital](imgs/shot_orbital_420.png)
```plot
n = 4
l = 2
m = 0
aspect: equal
range: [-3, 3, -1.5, 1.5]
heatmap((2n sqrt(x^2 + y^2))^(2l) exp(-2n sqrt(x^2 + y^2)) laguerre(n - l - 1, 2l + 1, 2n sqrt(x^2 + y^2))^2 legendre(l, m, x / sqrt(x^2 + y^2))^2)
```
<p align="center"><sub>A 4d hydrogen orbital, |ψ<sub>420</sub>|², drawn by the block below.</sub></p>

## Quick start

1. Install Plot MD from **Settings → Community plugins → Browse** ([installation](#installation)).
2. In any note, write a `plot` code block with one expression per line:

````markdown
```plot
x^2 - 4
sin^2(x) + 1
1/(x - 3)
```
````

<img src="imgs/basic_functions.png" width="80%"/>

Each line gets its own color, and the colors adapt to light and dark themes. Hover over a graph to read off coordinates.

## Contents

- [Quick start](#quick-start)
- [Installation](#installation)
- [The basics](#the-basics)
- [What you can plot](#what-you-can-plot)
- [Calculus and analysis](#calculus-and-analysis)
- [Equations](#equations)
- [Functions of two variables](#functions-of-two-variables)
- [Complex functions](#complex-functions)
- [Sliders and animation](#sliders-and-animation)
- [Styling: the `[...]` modifiers](#styling-the--modifiers)
- [Block options](#block-options)
- [Settings](#settings)
- [Development](#development)
- [Feedback](#feedback)
- [Credits and license](#credits-and-license)

For every function and argument, see the full reference in [`doc.md`](doc.md). For a note that exercises every feature, open [`examples.md`](examples.md) inside a vault.

## Installation

**From Obsidian**

1. Open **Settings → Community plugins** and turn off **Restricted mode** if it's on.
2. Click **Browse**, search for **Plot MD**, then click **Install** and **Enable**.

You can also open the [plugin page](https://obsidian.md/plugins?id=plot-md) and click **Install** there.

**By hand**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Bloomy-Yuki/plot-md/releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/plot-md/`.
3. Reload Obsidian and enable **Plot MD**.

> **Using QuickPlot too?** Both plugins draw `plot` blocks. Disable one of them, or give Plot MD a different keyword under **Settings → Plot MD → Code block keyword**.

## The basics

| You write | You get |
| :--- | :--- |
| `x^2 - 4`, `2sin(x)`, `\|x\|`, `sinx` | a function of $x$ (`y =` and `f(x) =` are optional) |
| `(1, 2)` | a point |
| `x = 3` | a vertical line |
| `// note` or `# note` | a comment, also at the end of a line |
| `x^2 [red, dashed, "label"]` | a styled line ([all modifiers](#styling-the--modifiers)) |
| `range: [-5, 5, -2, 2]` | a fixed window ([all block options](#block-options)) |

Without `range:`, every graph starts at $[-15, 15] \times [-5, 5]$, so plots across your notes share a scale. The window grows to fit points, vertices and shaded areas, but not endless waves like $\sin x$.

Hovering over a graph also shows two buttons, **Copy SVG** and **Copy PNG**, which copy the graph for slides or homework.

| Functions | Points and lines | Areas | Parametric curves |
| :---: | :---: | :---: | :---: |
| <img src="imgs/basic_functions.png"/> | <img src="imgs/basic_points.png"/> | <img src="imgs/basic_areas.png"/> | <img src="imgs/basic_parametric.png"/> |

## What you can plot

### Areas

```plot
area(sin(x), 0, pi) [cyan, "A"]      // between a curve and the x-axis
area(x + 1, 0.5x^2 - 1, -1.24, 3.24) // between two curves
```

`area` only fills. List the curves on their own lines too if you want their outlines.

### Parametric and polar curves

```plot
(6cos(t), 4sin(t))                  // t runs over [0, 2π] by default
(0.4t cos(t), 0.4t sin(t)) [t: 0..4pi]
r = 1 + cos(θ)                      // polar; θ, theta or t
```

<img src="imgs/ext_polar.png" width="60%"/>

### Piecewise functions

```plot
{x < 0: -x, 0 <= x < 2: x^2, 1}
```

Conditions can be chained (`0 <= x < 2`) and combined with `and`, `or` and `==`. The last piece without a condition is the "otherwise" case.

Jumps, holes and vertical asymptotes are marked on every function: a filled and an open dot at a jump, an open dot at a hole, and a faint dashed line at a pole.

| Piecewise | Poles and holes | `floor(x)` |
| :---: | :---: | :---: |
| <img src="imgs/ext_piecewise.png"/> | <img src="imgs/ext_poles.png"/> | <img src="imgs/ext_floor.png"/> |

## Calculus and analysis

Name a function with `f(x) = ...` and use it in later lines. Derivatives are computed exactly (power-series arithmetic), not by finite differences.

| You write | You get |
| :--- | :--- |
| `f'(x)`, `f''(x)`, `d/dx(x^2 sin(x))` | derivatives |
| `tangent(f, 1)` | the tangent line at $x = 1$ |
| `taylor(sin(x), 0, 7)` | the Taylor polynomial of degree 7 around 0 |
| `riemann(x^2, 0, 2, 8) [left]` | a Riemann sum with its value (`left`, `right`, `mid`, `trapezoid`, `lower`, `upper`) |
| `integral(cos(x), 0)` | the antiderivative $\int_0^x \cos t\,dt$ |
| `integral(cos(x), 0, 1.5)` | the shaded area, labelled with its value |
| `roots(f)`, `extrema(f)`, `inflections(f)` | marked points with coordinates |
| `intersect(f, g)` | where two graphs meet |

```plot
f(x) = x^3 - 3x
f'(x) [dashed]
tangent(f, 1.5)
extrema(f) [red]
```

| Derivative and tangent | Taylor polynomials | Riemann sum |
| :---: | :---: | :---: |
| <img src="imgs/ext_deriv.png"/> | <img src="imgs/ext_taylor.png"/> | <img src="imgs/ext_riemann.png"/> |
| **Roots, extrema, inflections** | **Intersections** | **Integrals** |
| <img src="imgs/ext_marks.png"/> | <img src="imgs/ext_intersect.png"/> | <img src="imgs/ext_integral.png"/> |

## Equations

### Implicit curves and regions

Any equation that isn't `y = f(x)` is drawn as a curve. Inequalities shade a region.

```plot
x^2 + y^2 = 4
y^2 = x^3 - x
y >= sin(x) [green]
```

| Implicit curves | Regions |
| :---: | :---: |
| <img src="imgs/ext_implicit.png"/> | <img src="imgs/ext_inequality.png"/> |

### Differential equations

```plot
y' = x - y, y(0) = 1                      // one solution curve
y' = y(1 - y), y(0) = 0.1, y(0) = 2 [field] // two solutions + slope field
y'' = -y - 0.2y', y(0) = 1, y'(0) = 0      // second order
```

Without an initial condition, `y' = ...` draws only its slope field.

### Phase portraits and vector fields

```plot
x' = y, y' = -sin(x), (0.5, 0), (2, 0), (3.1, 0.05) [field]
field(-y, x)
```

The points after the equations are starting points for orbits. An arrow shows the direction of time.

| Phase portrait | Vector field |
| :---: | :---: |
| <img src="imgs/ext_phase.png"/> | <img src="imgs/ext_field.png"/> |

## Functions of two variables

```plot
heatmap(sin(x) cos(y))           // colors by value, with a color bar
contour(sin(x) cos(y), 0) [white] // level curves; omit the levels for about ten
```

| `contour(x^2 - y^2)` | `heatmap` with a contour |
| :---: | :---: |
| <img src="imgs/ext_contour.png"/> | <img src="imgs/ext_heatmap.png"/> |

## Complex functions

A line that uses `z` is drawn as a **domain coloring**. The hue shows the argument of $f(z)$, and the brightness its size.

```plot
(z - 1)/(z^2 + z + 1) [plain]
```

| Style | Shows | Good for |
| :--- | :--- | :--- |
| `bands` (default) | rings that crowd at zeros and poles | zeros, poles and their order |
| `plain` | zeros black, poles white | the textbook look |
| `phase` | hue only | branch cuts, essential singularities |

| `z^3 - 1` | `plain` | `sin(z)` | `sqrt(z)` | `exp(1/z) [phase]` |
| :---: | :---: | :---: | :---: | :---: |
| <img src="imgs/complex_roots.png"/> | <img src="imgs/complex_plain.png"/> | <img src="imgs/complex_sin.png"/> | <img src="imgs/complex_sqrt.png"/> | <img src="imgs/complex_essential.png"/> |

- `i` is the imaginary unit. `exp`, `log`, `sqrt`, `conj`, `re`, `im`, `arg` and `gamma` all work.
- `zeta(z)` uses a fast built-in Riemann zeta and draws in under a second.
- Points and curves can be drawn on top, for example to mark zeros.
- One complex function per block.

`grid(f(z))` shows a **conformal map**: where $f$ sends a square grid.

<img src="imgs/ext_cgrid_exp.png" width="50%"/>

### Special functions

`gamma`, `lgamma`, `zeta`, `erf`, `beta(a, b)`, and the orthogonal polynomials `laguerre(k, α, x)`, `legendre(l, m, x)` and `hermite(n, x)`.

<img src="imgs/ext_sfun.png" width="60%"/>

## Sliders and animation

Any name you assign becomes a parameter. Add `[slider: min..max]` to get a slider above the plot.
![sin(a x) with its Taylor polynomial](imgs/shot_slider_taylor.png)
```plot
a = 1 [slider: 0..5, step: 0.1]
n = 3 [slider: 0..15, step: 1]
sin(a x)
taylor(sin(a x), 0, n) [dashed]
```

Add `play` for a ▶ button that sweeps the slider. `duration: 10s` sets the speed, and `bounce` sweeps back and forth.
![sin(k x) with a bouncing slider](imgs/shot_slider_bounce.png)

```plot
k = 1 [slider: 0.5..4, bounce, duration: 3s]
sin(k x)
```

Sliders also work in piecewise conditions, so one slider can switch between formulas: `{k == 1: ..., k == 2: ..., ...}`. For example, every hydrogen orbital $|\psi_{n\ell m}|^2$ in one heatmap, with sliders for $n$, $\ell$ and $m$:
![hydrogen orbital with sliders for n, l and m](imgs/shot_orbital_slider.png)

```plot
n = 3 [slider: 1..5, step: 1]
l = 2 [slider: 0..4, step: 1]
m = 1 [slider: 0..4, step: 1]
aspect: equal
range: [-3, 3, -1.5, 1.5]
heatmap((2n sqrt(x^2 + y^2))^(2l) exp(-2n sqrt(x^2 + y^2)) laguerre(n - l - 1, 2l + 1, 2n sqrt(x^2 + y^2))^2 legendre(l, m, x / sqrt(x^2 + y^2))^2)
```

## Styling: the `[...]` modifiers

Put modifiers in square brackets at the end of a line, in any order: `x^2 [cyan, dashed, "f"]`.

| Modifier | Values |
| :--- | :--- |
| Color | `red`, `cyan`, `purple`, `blue`, `green`, `orange`, `amber`, `yellow`, `pink`, `teal`, `gray`, or `#hex` |
| Line style | `solid`, `dashed`, `dotted`, `dashdot` |
| Label | `"text"`, may contain `$...$` LaTeX; `label` uses the formula itself |
| Label position | `at: -2` |
| Curve range | `t: 0..4pi`, `θ: 0..6pi` |
| Hide coordinates | `nolabel` (on `roots`, `extrema`, …) |
| Complex style | `bands`, `plain`, `phase` |
| Fields | `field` (slope field), `unit` (equal-length arrows) |
| Riemann rule | `left`, `right`, `mid`, `trapezoid`, `lower`, `upper` |
| Slider | `slider: a..b`, `step: s`, `play`, `duration: s`, `bounce` |

## Block options

One per line, anywhere in the block.

| Option | Effect |
| :--- | :--- |
| `range: [xMin, xMax, yMin, yMax]` | a fixed window |
| `height: 600` | graph height (default 320; the width is always 1000) |
| `aspect: equal` | the same scale on both axes, so circles are round |
| `ticks: pi` (`yticks: pi`) | ticks at multiples of $\pi$ |
| `log: x`, `log: y`, `log: xy` | logarithmic axes |
| `title:`, `xlabel:`, `ylabel:` | text, may contain `$...$` |
| `axes: off` (`x`, `y`, `on`) | hides both axes or one of them |
| `grid: off` | hides the grid lines |

| `ticks: pi` | `log: xy` | `aspect: equal` |
| :---: | :---: | :---: |
| <img src="imgs/ext_pi.png"/> | <img src="imgs/ext_log.png"/> | <img src="imgs/ext_aspect.png"/> |

## Settings

Under **Settings → Plot MD**:

- Theme mode and color order for light and dark themes
- Default line style and curve thickness
- Code block keyword (default `plot`)
- Whether `log(x)` means base 10
- Complex plot style and resolution
- Legend, hover coordinates, discontinuity marks and export buttons on or off
- Maximum graph width

## Development

```sh
npm install
npm run build   # type-checks and writes main.js
npm test        # unit tests
```

The source is in `src/`. `main.ts` holds the plugin, and the numerical parts (ODEs, implicit curves, complex functions, calculus, analysis, orthogonal polynomials) each have their own module.

## Feedback

Found a bug, or a formula that doesn't plot the way you expect? Open an [issue](https://github.com/Bloomy-Yuki/plot-md/issues) with the code block that causes it.

## Credits and license

Plot MD is based on [QuickPlot](https://github.com/pensaci/obsidian-quickplot) by pensaci. Both are released under the [MIT License](LICENSE). Expressions are evaluated with [mathjs](https://mathjs.org).
