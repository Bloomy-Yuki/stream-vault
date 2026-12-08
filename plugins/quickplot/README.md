<h1 align="center">QuickPlot</h1>
<p align="center">
  Blazing fast, lightweight SVG math plotter for Obsidian.
</p>

<img src="imgs/plot_mode.gif" width="100%"/>

I built this because I take a lot of math notes and I couldn't find a **simple** and **fast** tool to sketch functions, points and shaded sets without clicking through menus or writing 20 lines of YAML for a simple function.
All you do is open a `plot` code block, type one expression per line, and get a clean vector plot

|               Functions               |                Points and vertical lines                |
| :-------------------------------------------------: | :--------------------------------------------: |
|  <img src="imgs/f2.png" width="90%"/>   | <img src="imgs/f3.png" width="90%"/> |
|               Areas and sets               |                Parametric curves                |
| <img src="imgs/f6.png" width="90%"/> |  <img src="imgs/f5.png" width="90%"/>  |



## Quick Example

<table>
  <thead>
    <tr>
      <th align="center">Snippet</th>
      <th align="center">Result</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
0.05x^3 - 0.8x
ln(x)
2*cosx + sinx [dashed]
|0.4x| - 3 [dotted]
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/f1.png" width="90%"/>
      </td>
    </tr>
  </tbody>
</table>

Each line gets plotted on the same axes and automatically cycles through a high-contrast color palette (**which adapts to Obsidian's Dark and Light themes**).

## What You Can Plot

### Functions
Write standard math expressions, you don't need `y =` or `f(x) =` (though they work too). Implicit multiplication (`2x`, `3sin(x)`), shorthand trig (`sinx`, `cosx`), absolute values (`|x|`), and comments are all supported. Comments are lines starting with `//` or `#`, or a trailing `// ...` after an expression (`x^2 // parabola`).

<table>
  <thead>
    <tr>
      <th align="center">Snippet</th>
      <th align="center">Result</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
// These all work out of the box
x^2 - 4
sin^2(x) + 1
1/(x - 3)
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/f2.png" width="90%"/>
      </td>
    </tr>
  </tbody>
</table>

### Points & Vertical Lines
Use `(x, y)` for points and `x = a` for vertical lines or asymptotes:

<table>
  <thead>
    <tr>
      <th align="center">Snippet</th>
      <th align="center">Result</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
1/(x - 4) [cyan, "f(x)"]
x = 4 [gray, dashed, "x = 4"]
(0, -0.25) [red, "(0, -1/4)"]
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/f3.png" width="90%"/>
      </td>
    </tr>
  </tbody>
</table>

### Areas & Sets (`area`)
`area()` draws a shaded region between two $x$-bounds (`a` and `b`, which can also be expressions like `-pi/2` or `sqrt(2)`). It accepts either **3 arguments** (between one curve and the $x$-axis) or **4 arguments** (trapped between two curves, in either order):

- **`area(f, a, b)`** — shades the area between $y = f(x)$ and the $x$-axis from $x = a$ to $x = b$.
- **`area(f, g, a, b)`** — shades the region bounded between $y = f(x)$ and $y = g(x)$ from $x = a$ to $x = b$.

> **Note:** `area()` only draws the shaded fill—if you also want a crisp outline stroke on the boundary curves, list those functions on their own lines as well.

<table>
  <thead>
    <tr>
      <th align="center">Snippet</th>
      <th align="center">Result</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
// 1. Area between two curves: area(f, g, a, b)
x + 1
0.5x^2 - 1
area(x + 1, 0.5x^2 - 1, -1.24, 3.24) [purple, "S"]
(-1.24, -0.24) [red]
(3.24, 4.24) [red]

// 2. Or under a single curve: area(f, a, b)
area(sin(x), pi, 4pi) [cyan, "A"]
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/f6.png" width="90%"/>
      </td>
    </tr>
  </tbody>
</table>

### Parametric Curves
Any `(x(t), y(t))` pair using `t` is treated as a parametric curve. By default $`t \in [0, 2\pi]`$, or you can pass a custom interval with `t: a..b`:

<table>
  <thead>
    <tr>
      <th align="center">Snippet</th>
      <th align="center">Result</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
range: [-10, 10, -6, 6]
(6*cos(t), 4*sin(t)) [cyan, "Ellipse"]
(0.4*t*cos(t), 0.4*t*sin(t)) [amber, dashed, t: 0..4*pi]
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/f5.png" width="90%"/>
      </td>
    </tr>
  </tbody>
</table>

### Complex Functions (domain coloring)
Any line that uses the variable `z` is treated as a complex function $f: \mathbb{C} \to \mathbb{C}$ and drawn as a **domain coloring** of the complex plane. Each point $z = x + iy$ is colored by the value $w = f(z)$:

- **Hue = argument** $\arg f(z)$: positive reals are red, $+i$ is yellow-green, negative reals are cyan, $-i$ is violet. Going once around a simple zero runs through every hue once (counter-clockwise: red → yellow → green → cyan → blue → magenta); going around a simple pole runs through them in the opposite direction.
- **Brightness = modulus** $|f(z)|$, depending on the style (below).

Write the expression the same way as real functions: `f(z) =` and `w =` prefixes are optional, `i` is the imaginary unit, and `2z`, `3i`, `sinz`, `|z|` and `e^z` all work. Every [mathjs function](https://mathjs.org/docs/reference/functions.html) that accepts complex numbers is available, e.g. `exp`, `log`, `sqrt` (principal branches), `conj`, `re`, `im`, `arg`, `gamma`, `lgamma`. The Riemann zeta function `zeta` is replaced by a fast implementation (Borwein's algorithm plus the functional equation, ~2 µs per call instead of ~1 ms in mathjs; checked against mpmath to about $10^{-12}$ relative error for $|\operatorname{Im} z| \le 250$), so `zeta(z)` plots in under a second.

- The default window is $[-3, 3] \times [-2i, 2i]$. Change it with `range: [xMin, xMax, yMin, yMax]`; there is no auto-expansion in complex mode.
- Both axes always use the **same scale** (the graph height adapts), so circles stay circles. The imaginary axis is labelled `i`, `2i`, `−i`, ….
- Points, vertical lines, parametric curves and ordinary $y = f(x)$ curves can be drawn **on top**, e.g. to mark zeros or poles or to draw the unit circle.
- One complex function per block. Further `z` lines are reported as an error; use a second block.
- Hovering shows `z` and the value `f(z)` under the cursor.

**Styles** — add `[bands]`, `[plain]` or `[phase]` to the line, or set a default in the settings:

| Style | Brightness | Good for |
| :--- | :--- | :--- |
| `bands` (default) | Repeats for every doubling of $\lvert f \rvert$, so the bands crowd together at zeros and poles | Spotting zeros, poles and their order; reading off growth |
| `plain` | Zeros are black, poles are white, $\lvert f \rvert = 1$ is full color | Classic textbook look; separating zeros from poles at a glance |
| `phase` | Constant (hue only) | Branch cuts, essential singularities, winding numbers |

<table>
  <thead>
    <tr>
      <th align="center">Snippet</th>
      <th align="center">Result</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
// Roots of unity: three zeros, marked
z^3 - 1
(1, 0) [white]
(-0.5, 0.866) [white]
(-0.5, -0.866) [white]
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/complex_roots.png" width="90%"/>
      </td>
    </tr>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
// Zero at 1 (black), poles at -1/2 ± i√3/2 (white)
(z - 1)/(z^2 + z + 1) [plain]
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/complex_plain.png" width="90%"/>
      </td>
    </tr>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
// Zeros of sin at kπ, growth in the imaginary direction
range: [-6.5, 6.5, -2, 2]
sin(z)
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/complex_sin.png" width="90%"/>
      </td>
    </tr>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
// Branch cut of the principal square root
sqrt(z)
(cos(t), sin(t)) [white, dashed]
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/complex_sqrt.png" width="90%"/>
      </td>
    </tr>
    <tr>
      <td align="left">
<pre><code class="language-plot">&#96;&#96;&#96;plot
// Essential singularity at 0
range: [-1, 1, -1, 1]
exp(1/z) [phase]
&#96;&#96;&#96;</code></pre>
      </td>
      <td align="center">
        <img src="imgs/complex_essential.png" width="90%"/>
      </td>
    </tr>
  </tbody>
</table>

> **Performance:** a domain coloring evaluates $f$ once per pixel (about 140,000 times at the default resolution), which takes a fraction of a second for typical functions. Lower **Complex plot resolution** in the settings if a heavy function feels slow; raise it for sharper exports. Images are cached, so switching themes does not recompute them.

### Differential Equations
Lines starting with `y' =`, `y'' =` or `dy/dx =` are ordinary differential equations. They are solved numerically (classical Runge–Kutta, about 2000 steps across the window, forwards and backwards from each initial point) and each solution is drawn as a curve, with a dot at its initial point.

```plot
// first order, one solution through (0, 1)
y' = x - y, y(0) = 1
// several initial conditions plus the slope field
y' = y(1 - y), y(0) = 0.1, y(0) = 2 [field]
// second order: needs y(a) and y'(a)
y'' = -y - 0.2 y', y(0) = 1, y'(0) = 0
```

A first-order line without initial conditions, such as `y' = x - y`, draws just its slope field.

- **First order** `y' = f(x, y)`: every `y(a) = b` adds one solution curve. Without any initial condition, the slope field is drawn instead.
- **Second order** `y'' = f(x, y, y')`: give `y(a) = b` and `y'(a) = c` at the same point. For several curves, repeat the pair; the first `y(…)` goes with the first `y'(…)`, and so on.
- **`[field]`** draws the slope field (direction field) of a first-order equation in the line's color.
- **Blow-up:** a solution stops when it runs far out of the window (for example $y' = y^2$ at its vertical asymptote), instead of drawing a false vertical line.
- `y(1 - y)` means $y \cdot (1 - y)$ here, not a function call. Initial values can be expressions: `y(pi/2) = sqrt(2)`.
- Hover shows the value of every solution at the cursor's $x$.

### Implicit Curves & Regions
Any equation that is not of the form `y = f(x)` is drawn as an **implicit curve** $F(x, y) = 0$: circles, conics, elliptic curves, level sets. An **inequality** shades the region where it holds; the boundary is dashed for `<`, `>` and solid for `<=`, `>=` (also `≤`, `≥`).

```plot
x^2 + y^2 = 4
y^2 = x^3 - x [red]
x = y^2 - 3 [green]
```

```plot
range: [-4, 4, -3, 3]
x^2 + y^2 < 4
y >= sin(x) [green]
```

| Implicit curves | Regions |
| :---: | :---: |
| <img src="imgs/ext_implicit.png" width="95%"/> | <img src="imgs/ext_inequality.png" width="95%"/> |

- `x = 3` is still a vertical line; `x = y^2` (with `y` on the right) is an implicit curve.
- The curve is traced on a grid (marching squares). False lines at poles, like the jump of $y = 1/x$ across $x = 0$ in `x y = 1`, are removed.
- Closed curves outside the default window (a circle of radius 8) expand the axes automatically.

### Calculus: Derivatives, Tangents, Taylor Polynomials, Riemann Sums
Name a function with `f(x) = ...` and later lines can use `f(...)`, its derivatives `f'(x)` and `f''(x)`, and the helpers below. Derivatives are **exact up to rounding** (computed with power-series arithmetic, not finite differences).

```plot
range: [-3, 3, -4, 6]
f(x) = x^3 - 3x ["f"]
f'(x) [dashed, "f'"]
tangent(f, 1.5) [amber]
```

```plot
range: [-7, 7, -3, 3]
sin(x) [dotted, gray]
taylor(sin(x), 0, 3)
taylor(sin(x), 0, 7)
taylor(sin(x), 0, 11)
```

| `f`, `f'`, tangent | Taylor polynomials of $\sin$ |
| :---: | :---: |
| <img src="imgs/ext_deriv.png" width="95%"/> | <img src="imgs/ext_taylor.png" width="95%"/> |

| Syntax | Draws |
| :--- | :--- |
| `f(x) = ...` | the function, and defines `f` for the rest of the block |
| `f'(x)`, `f''(x)` | first and second derivative (usable inside expressions: `f(x) - f'(x)`) |
| `d/dx(x^2 sin(x))`, `d^2/dx^2(...)` | derivative of an expression, without naming it |
| `tangent(f, a)` or `tangent(sin(x), a)` | tangent line at $x = a$, with a dot at the point |
| `taylor(f, a, n)` | Taylor polynomial of degree $n$ (0–40) around $x = a$, with a dot at the centre |
| `riemann(f, a, b, n) [rule]` | $n$ rectangles over $[a, b]$ and the value of the sum as a label |

Riemann rules: `left`, `right`, `mid` (default), `trapezoid`, and `lower` / `upper` for Darboux sums (minimum / maximum on each piece, sampled numerically).

```plot
range: [-0.5, 2.5, -0.5, 4.5]
riemann(x^2, 0, 2, 8) [left]
x^2
```

<img src="imgs/ext_riemann.png" width="60%"/>

> Functions without a series rule (`gamma`, `zeta`, `beta`, `erf`) still work: derivatives fall back to a 5-point finite difference, and Taylor coefficients to the Cauchy integral formula on a circle of radius ½ (exact for functions that are analytic on that disc).

### Parameters & Sliders
`a = 2` defines a parameter for the whole block, in any order. Add `[slider: min..max]` (optional `step: s`) to get a slider above the plot; dragging it redraws the plot live.

```plot
a = 1 [slider: 0..5, step: 0.1]
n = 3 [slider: 0..15, step: 1]
sin(a x)
taylor(sin(a x), 0, n) [dashed]
```

- Parameter names can be any identifier except `x`, `y`, `z`, `t`, `r`, `w`, `e`, `i`, `pi`.
- Parameters work in expressions, curve ranges (`t: 0..a`), initial conditions, and the arguments of `riemann`, `taylor`, `tangent`, `grid` and so on. Counts like the Taylor degree or the number of Riemann pieces must be whole numbers, so give their sliders `step: 1`. `range:` and `height:` take plain numbers only.
- `[slider]` without a range uses value ± 5.

### Polar Curves
`r = f(θ)` draws a polar curve for $\theta \in [0, 2\pi]$. Write the angle as `θ`, `theta` or `t`; change the range with `[θ: a..b]` (or `t: a..b`).

```plot
range: [-3, 3, -2, 2]
r = 1 + cos(θ)
r = θ/6 [θ: 0..6pi, red]
```

<img src="imgs/ext_polar.png" width="60%"/>

Tip: the axes have different scales by default; add `height:` or a `range:` with the right proportions for true shapes.

### Phase Portraits & Vector Fields
A planar system `x' = P(x, y), y' = Q(x, y)` (also `dx/dt = ...`) is drawn as a **phase portrait**: list starting points `(x0, y0)` after the equations to trace their orbits, with an arrowhead showing the direction of time. Without starting points you get the direction field; `[field]` adds it to orbits.

```plot
range: [-7, 7, -3.2, 3.2]
x' = y, y' = -sin(x), (0.5, 0), (2, 0), (3.1, 0.05), (-6.5, 2.2) [field]
```

<img src="imgs/ext_phase.png" width="80%"/>

`field(P, Q)` draws any vector field $F(x, y) = (P, Q)$; arrow lengths are proportional to $|F|$, or all equal with `[unit]`.

```plot
range: [-3, 3, -2, 2]
field(-y, x)
```

<img src="imgs/ext_field.png" width="60%"/>

- Orbits are traced by arc length, so slow and fast parts look equally smooth. They stop at equilibria, when they close up, or when they leave the window.
- Only autonomous systems (no `t` on the right-hand side) can be drawn this way.
- Hover shows $F = (P, Q)$ at the cursor.

### Contour Lines & Heatmaps
`contour(f(x, y))` draws about ten labelled level curves; give the levels yourself with `contour(f, 1, 4, 9)`. `heatmap(f(x, y))` colors the plane by value (viridis colormap, with a color bar). The two combine well.

```plot
range: [-3, 3, -2, 2]
contour(x^2 - y^2)
```

```plot
range: [-6, 6, -3, 3]
heatmap(sin(x) cos(y))
contour(sin(x) cos(y), 0) [white]
```

| `contour` | `heatmap` + zero level |
| :---: | :---: |
| <img src="imgs/ext_contour.png" width="95%"/> | <img src="imgs/ext_heatmap.png" width="95%"/> |

The color scale spans the 2nd–98th percentile of the values in the window, so a pole does not wash out the picture. Hover shows $f(x, y)$.

### Conformal Maps & Special Functions
`grid(f(z))` shows how $f$ maps a square grid: the images of the horizontal lines $\operatorname{Im} z = c$ (first color) and vertical lines $\operatorname{Re} z = c$ (second color) of the square $[-1, 1] \times [-i, i]$, drawn in the $w$-plane with equal axis scales. Choose the source rectangle and the number of lines with `grid(f(z), xMin, xMax, yMin, yMax, lines)`.

```plot
grid(exp(z), -1, 1, -pi, pi, 12)
```

<img src="imgs/ext_cgrid_exp.png" width="55%"/>

Special functions (real and complex unless noted):

| Function | Notes |
| :--- | :--- |
| `gamma`, `lgamma` | from mathjs |
| `zeta` | fast built-in Riemann zeta (see above) |
| `erf` | real: mathjs; complex: built-in (power series near the imaginary axis, continued fraction elsewhere; checked against mpmath to $10^{-13}$) |
| `beta(a, b)` | Euler Beta $\Gamma(a)\Gamma(b)/\Gamma(a+b)$ |

```plot
range: [-0.5, 4, -1.5, 3]
beta(x, 2) ["B(x, 2)"]
erf(x) ["erf"]
```

<img src="imgs/ext_sfun.png" width="60%"/>

`erf(z)` also works as a domain coloring: its first non-real zeros sit near $\pm 1.45 \pm 1.88i$.

### Exporting
Hovering over a graph shows **Copy SVG** and **Copy PNG** buttons next to the coordinates. PNG is rendered at twice the screen resolution on the note's background color, ready to paste into homework or slides. Turn the buttons off in the settings (**Show export buttons**).

## Styling & Labels

Add optional modifiers inside square brackets `[...]` at the end of any line, in whatever order you want:

| Modifier | Options | Example |
| :--- | :--- | :--- |
| **Color** | `red`, `cyan`, `purple`, `blue`, `green`, `orange`, `amber`, `yellow`, `pink`, `teal`, `gray`, or any `#hex` | `x^2 [cyan]` |
| **Line style** | `solid`, `dashed`, `dotted`, `dashdot` | `ln(x) [dashed]` |
| **Custom label** | Text in quotes (`"..."`) placed automatically near the curve/point | `x^2 + 2x ["f(x)"]` |
| **Auto label** | `label` uses the expression itself as the label | `cos(x) [label]` |
| **Label position** | `at: <x>` anchors the label at a specific $x$-coordinate | `x^2 ["f(x)", at: -2]` |
| **Complex style** | `bands`, `plain`, `phase` (complex `z` lines only) | `1/z [plain]` |
| **Slope / direction field** | `field` (first-order `y' = …` lines and `x' = …, y' = …` systems) | `y' = x - y, y(0) = 1 [field]` |
| **Equal-length arrows** | `unit` (`field(P, Q)` lines) | `field(x, y) [unit]` |
| **Riemann rule** | `left`, `right`, `mid`, `trapezoid`, `lower`, `upper` | `riemann(x^2, 0, 2, 8) [left]` |
| **Parameter range** | `t: a..b` (also `θ: a..b`) for parametric and polar curves | `r = θ [θ: 0..4pi]` |
| **Slider** | `slider: a..b`, `step: s` (parameter lines only) | `a = 1 [slider: 0..5]` |

## Axes & Extra Features

- **Consistent default window:** Graphs start at `[-15, 15] × [-5, 5]` so plots across your notes keep the same scale and proportions.
- **Smart auto-expansion:** If a parabola's vertex, a point, or a shaded region falls outside the default window, the axes expand to fit it (while ignoring infinite periodic waves like $\sin(x)$ so they don't stretch the $x$-axis). You can also lock custom bounds manually with `range: [xMin, xMax, yMin, yMax]`.
- **Graph height:** add `height: <n>` to a block to change how tall the graph is (default 320; allowed 120–2000). The graph is always 1000 units wide and scales to the note width, so `height: 600` is roughly 0.6× the width. Setting a height also labels the $y$-axis. For complex plots without `range:`, the imaginary range grows with the height so both axes keep the same scale.
- **LaTeX / TikZ styling:** Uses Computer Modern serif typography (`KaTeX_Main` / Latin Modern) so the plots match inline LaTeX math in Obsidian.
- Hover over any plot to inspect live `(x, y)` coordinates (for complex plots: `z` and `f(z)`).

## Test View

Paste this section into an Obsidian note (or open this README inside your vault) to check every complex-plot feature at once. Each block says what you should see. On GitHub the blocks show as plain code.

**1. Default window, default style.** Three zeros on the unit circle, each surrounded by tight rings; every hue appears once around each zero. Axes have equal scale, imaginary ticks read `−i`, `i`.

```plot
z^3 - 1
```

**2. Zeros vs. poles (`plain`).** Black spot at $z = 1$, white spots at $-\tfrac12 \pm \tfrac{\sqrt3}{2}i$, dark red far to the right (since $f(z) \approx 1/z$ there).

```plot
f(z) = (z - 1)/(z^2 + z + 1) [plain]
```

**3. Pole of order 2 vs. simple zero (`phase`).** Around $z = i$ the colors cycle twice (in reverse); around $z = -1$ once.

```plot
(z + 1)/(z - i)^2 [phase]
(0, 1) [white, "pole, order 2"]
(-1, 0) [white, "zero"]
```

**4. Custom wide window.** Zeros of $\sin$ at $-2\pi, -\pi, 0, \pi, 2\pi$; graph is a short strip, ticks every 2 on the real axis.

```plot
range: [-6.5, 6.5, -2, 2]
w = sinz
```

**5. Overlays.** Dashed white unit circle drawn on top of the branch cut of $\sqrt z$ (color jumps across the negative real axis).

```plot
sqrt(z)
(cos(t), sin(t)) [white, dashed]
x = -1 [gray, dotted]
```

**6. Square window, essential singularity.** Bands pile up infinitely at $0$; graph is square.

```plot
range: [-1, 1, -1, 1]
exp(1/z) [phase]
```

**7. Shorthand syntax.** `2z`, `3i`, `|z|`, `e^z` and `conj` all parse; no error box.

```plot
e^z + 2z - 3i + |z| * conj(z) / 10
```

**8. Errors.** Expect one red error line saying only one complex function can be drawn per block, and the plot of $z^2$ above it.

```plot
z^2
1/z
```

**9. Typo.** Expect an error box `Undefined function foo` and an empty real-valued grid.

```plot
z^2 + foo(z)
```

**10. Real plots unchanged.** A normal $[-15, 15] \times [-5, 5]$ graph with no color background.

```plot
x^2 - 4
1/(x - 3) [dashed]
(2, 0) [red]
```

**11. ODE vs. exact solution.** The solid red solution of $y' = -2xy$, $y(0) = 1$ lies exactly on the dotted $e^{-x^2}$.

```plot
range: [-3, 3, -0.5, 1.5]
dy/dx = -2 x y, y(0) = 1 [red, "Gaussian"]
exp(-x^2) [dotted]
```

**12. Logistic equation with slope field.** Curves from $y(0) = 0.1$ and $y(0) = 2$ both approach $y = 1$; the one from $y(0) = -0.05$ falls away. Short segments along $y = 0$ and $y = 1$ are flat.

```plot
range: [-6, 6, -1, 3]
y' = y(1 - y), y(0) = 0.1, y(0) = 2, y(0) = -0.05 [field]
```

**13. Blow-up.** $y = 1/(1 - x)$ shoots up and stops at the asymptote $x = 1$; it is not continued on the other side.

```plot
range: [-4, 4, -1, 6]
y' = y^2, y(0) = 1 [field]
x = 1 [gray, dotted]
```

**14. Second order.** Damped oscillator: shrinking waves to the right of $x = 0$, growing ones to the left.

```plot
y'' = -y - 0.2 y', y(0) = 1, y'(0) = 0
```

**15. ODE errors.** Two red error lines: the second-order equation is missing $y'(0)$, and `[field]` is refused for a second-order equation.

```plot
y'' = -y, y(0) = 1
y'' = -y, y(0) = 0, y'(0) = 1 [field]
```

**16. Implicit curves.** A circle of radius 2, the two pieces of $y^2 = x^3 - x$ (an oval and an open branch), a sideways parabola, and the two branches of the hyperbola $xy = 1$.

```plot
range: [-4, 4, -3, 3]
x^2 + y^2 = 4
y^2 = x^3 - x [red]
x = y^2 - 3 [green]
x y = 1 [purple]
```

**17. Regions.** A blue disc with a dashed edge (strict `<`) and everything above $\sin x$ in green with a solid edge (`>=`); the overlap is darker.

```plot
range: [-4, 4, -3, 3]
x^2 + y^2 < 4
y >= sin(x) [green]
```

**18. Derivatives and tangent.** $f = x^3 - 3x$, its dashed derivative crossing zero at $x = \pm1$ (where $f$ has its extrema), the amber tangent touching $f$ at $x = 1.5$, and the dotted second derivative, a straight line through the origin.

```plot
range: [-3, 3, -4, 6]
f(x) = x^3 - 3x ["f"]
f'(x) [dashed, "f'"]
f''(x) [dotted]
tangent(f, 1.5) [amber]
```

**19. Taylor polynomials.** Degrees 3, 7 and 11 of $\sin$ at 0, each hugging the dotted sine on a wider interval. The last line uses the Cauchy-integral fallback for $\Gamma$ and should follow the dotted $\Gamma$ near $x = 2$.

```plot
range: [-7, 7, -3, 3]
sin(x) [dotted, gray]
taylor(sin(x), 0, 3)
taylor(sin(x), 0, 7)
taylor(sin(x), 0, 11)
```

```plot
range: [0.2, 4, -1, 4]
gamma(x) [dotted, gray]
taylor(gamma(x), 2, 4)
```

**20. `d/dx` and inline comments.** The derivative of $x^2 \sin x$; the comment after `//` is ignored.

```plot
d/dx(x^2 sin(x)) // = 2x sin x + x^2 cos x
2x sin(x) + x^2 cos(x) [dotted, gray]
```

**21. Riemann sums.** Eight left rectangles under $x^2$ and the label `left sum ≈ 2.1875`. Change `left` to `upper` and it reads `≈ 3.1875`.

```plot
range: [-0.5, 2.5, -0.5, 4.5]
riemann(x^2, 0, 2, 8) [left]
x^2
```

**22. Sliders.** Two sliders above the plot. Dragging `a` changes the frequency, `n` the degree of the dashed Taylor polynomial.

```plot
a = 1 [slider: 0..5, step: 0.1]
n = 3 [slider: 0..15, step: 1]
sin(a x)
taylor(sin(a x), 0, n) [dashed]
```

**23. Polar curves.** A cardioid through the origin and a red spiral making three turns.

```plot
range: [-3, 3, -2, 2]
r = 1 + cos(θ)
r = θ/6 [θ: 0..6pi, red]
```

**24. Phase portrait.** The pendulum: closed orbits around the origin, a wavy orbit above the separatrix moving right, and faint direction arrows.

```plot
range: [-7, 7, -3.2, 3.2]
x' = y, y' = -sin(x), (0.5, 0), (2, 0), (3.1, 0.05), (-6.5, 2.2) [field]
```

**25. Vector fields.** Blue arrows circling the origin, growing outwards; red arrows of equal length pointing away from it.

```plot
range: [-3, 3, -2, 2]
field(-y, x)
field(x, y) [unit, red]
```

**26. Contours and heatmap.** Hyperbolas labelled with their levels; below, a viridis checkerboard with a color bar and white zero lines on the cell edges.

```plot
range: [-3, 3, -2, 2]
contour(x^2 - y^2)
```

```plot
range: [-6, 6, -3, 3]
heatmap(sin(x) cos(y))
contour(sin(x) cos(y)) [red]
```

**27. Conformal grids.** $z^2$ maps the square to a lens of orthogonal parabolas; $e^z$ maps a strip to circles and rays. Imaginary ticks read `i`.

```plot
grid(z^2)
```

```plot
grid(exp(z), -1, 1, -pi, pi, 12)
```

**28. Special functions.** $B(x, 2) = 1/(x(x+1))$ (0.5 at $x = 1$) and $\operatorname{erf}$; then the domain coloring of $\operatorname{erf}(z)$ with zeros at $0$ and near $\pm1.45 \pm 1.88i$.

```plot
range: [-0.5, 4, -1.5, 3]
beta(x, 2) ["B(x, 2)"]
erf(x) ["erf"]
```

```plot
range: [-3, 3, -2.5, 2.5]
erf(z)
```

**29. Errors.** Five red lines: `g'` without a definition, `taylor` of $|x|$ at its kink, a reversed Riemann interval, a non-autonomous system, and a chained inequality.

```plot
g'(x)
taylor(abs(x), 0, 3)
riemann(x^2, 2, 0, 4)
x' = y, y' = -x + t
x < y < 2
```

## Installation

1. Open **Settings → Community plugins** in Obsidian.
2. Turn off **Restricted mode**, click **Browse**, and search for **QuickPlot**.
3. Click **Install**, then **Enable**.


*(If installing manually or via BRAT, grab `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release and place them in `<your-vault>/.obsidian/plugins/quickplot/`.)*

