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
Write standard math expressions, you don't need `y =` or `f(x) =` (though they work too). Implicit multiplication (`2x`, `3sin(x)`), shorthand trig (`sinx`, `cosx`), absolute values (`|x|`), and comments (`//` or `#`) are all supported.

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

## Installation

1. Open **Settings → Community plugins** in Obsidian.
2. Turn off **Restricted mode**, click **Browse**, and search for **QuickPlot**.
3. Click **Install**, then **Enable**.


*(If installing manually or via BRAT, grab `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release and place them in `<your-vault>/.obsidian/plugins/quickplot/`.)*

