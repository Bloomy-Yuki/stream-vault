# Plot MD: test view

Open this file inside an Obsidian vault with the plugin enabled to check every feature at once. Each block says what you should see. On GitHub the blocks show as plain code.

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

**30. Equal aspect and π ticks.** A round circle of radius 2 with a red cardioid inside, in a graph about 0.6 times as tall as wide. Below, $\sin$ and $\cos$ with ticks $-2\pi, -3\pi/2, \dots, 2\pi$; the curves cross the axis exactly at the ticks.

```plot
aspect: equal
range: [-3, 3, -2, 2]
x^2 + y^2 = 4
r = 1 + cos(θ) [red]
```

```plot
ticks: pi
range: [-7, 7, -1.5, 1.5]
sin(x)
cos(x)
```

**31. Log axes.** First: $e^x$ is a straight line, $x^3$ bends; decade ticks $0.01 \dots 10^5$ on the left. Second (log–log): three straight lines of slopes $2$, $\tfrac12$ and $-1$ crossing at $(1, 1)$, labelled with rendered math.

```plot
log: y
range: [0, 10, 0.01, 100000]
exp(x) ["$e^x$"]
x^3 ["$x^3$"]
```

```plot
log: xy
x^2 ["$x^2$"]
sqrt(x) ["$\sqrt{x}$"]
1/x ["$1/x$"]
```

**32. Titles and axis labels.** Heading "Free fall: $h(t)$" above the graph, $t$ (s) at the right end of the $x$-axis, $h$ (m) at the top of the $y$-axis, all with real math.

```plot
title: Free fall: $h(t) = 125 - 4.9t^2$
xlabel: $t$ (s)
ylabel: $h$ (m)
range: [-0.5, 5.5, -10, 130]
125 - 4.9x^2
```

**33. Roots, extrema, inflection points, intersections.** Zeros at $\pm1.732$ and $0$, a red maximum $(-1, 2)$ and minimum $(1, -2)$, the green inflection point at the origin (one label for it). Below: the intersection of $\cos x$ and $x$ at $(0.7391, 0.7391)$.

```plot
range: [-3, 3, -4, 4]
f(x) = x^3 - 3x
roots(f)
extrema(f) [red]
inflections(f) [green]
```

```plot
range: [-2, 3, -1.5, 2]
cos(x)
x
intersect(cos(x), x) [amber]
```

**34. Integrals.** The antiderivative of $\cos$ starting at $0$ is $\sin$ (solid, with a dot at the origin); the green area from $0$ to $1.5$ is labelled `∫ ≈ 0.997495` $= \sin 1.5$.

```plot
range: [-7, 7, -2, 2]
cos(x) [dotted]
integral(cos(x), 0)
integral(cos(x), 0, 1.5) [green]
```

**35. Piecewise.** $-x$ on the left, a parabola on $[0, 2)$ ending in an open dot at $(2, 4)$, then the constant $1$ starting with a filled dot at $(2, 1)$. Below: the line $y = x$ with an open dot at $(1, 1)$ and a filled dot at $(1, 3)$.

```plot
range: [-3, 4, -1, 5]
{x < 0: -x, 0 <= x < 2: x^2, 1}
```

```plot
range: [-2, 4, -2, 4]
f(x) = {x == 1: 3, x}
```

**36. Discontinuities.** Dashed asymptotes at $x = 3$ and at every pole of $\tan$; open dots at $(0, 1)$ for $\sin(x)/x$ and at $(-1, -2)$ for $(x^2 - 1)/(x + 1)$. Below: the steps of $\lfloor x \rfloor$, filled on the left end, open on the right.

```plot
range: [-6, 6, -5, 5]
1/(x-3)
tan(x) [green]
sin(x)/x [red]
(x^2-1)/(x+1) [purple]
```

```plot
range: [-4, 4, -4, 4]
floor(x)
```

**37. Errors.** Two red lines: an unknown log axis and a log axis with a negative range; the line $y = x$ is drawn with linear axes. Below: one red line, because `aspect: equal` can't be combined with log axes; the plot keeps its log axis.

```plot
log: q
range: [-1, 1, -1, 1]
log: y
x
```

```plot
log: y
aspect: equal
exp(x)
```

**38. Animated sliders.** A ▶ button next to each slider. Pressing the first sweeps $a$ from 0 to 30 in 20 s: the point traces $\zeta(\tfrac12 + ai)$ while the gray curve grows behind it, passing through the origin at the zeros $a \approx 14.13, 21.02, 25.01$, then jumps back to 0. The second goes back and forth between 0.5 and 4, changing the frequency of the sine; the button shows ⏸ while playing.

```plot
a = 0 [slider: 0..30, step: 0.05, play, duration: 20s]
(re(zeta(1/2 + a*i)), im(zeta(1/2 + a*i)))
(re(zeta(1/2 + t*i)), im(zeta(1/2 + t*i))) [t: 0..a, gray]
```

```plot
k = 1 [slider: 0.5..4, bounce, duration: 3s]
sin(k x)
```

**39. Hidden axes and grid.** First: only the sine curve, no axes, ticks, numbers or grid lines. Second: the $x$-axis with its ticks and the name $t$, but no $y$-axis (and no $h$) and no grid. Third: a heatmap with no axes, but with its color bar.

```plot
axes: off
grid: off
sin(x)
```

```plot
axes: x
grid: off
xlabel: $t$
ylabel: $h$
sin(x)
```

```plot
axes: off
grid: off
aspect: equal
range: [-3, 3, -1.5, 1.5]
heatmap(sin(3x) cos(3y))
```
