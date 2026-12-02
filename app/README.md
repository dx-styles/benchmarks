# The app scene

The main scene packs its styles into 41 pure style modules, a small and dense module graph.
A real application has its styles next to component code, reads its tokens through
re-export barrels, and has thousands of ordinary modules around them. The app scene adds
that shape, at a size you choose, on top of the same design system, so that every library
builds an application of that size in its own idiom.

Its results go to `results/<time>-app.{json,md}`; `RESULTS.md` and `npm run summary` do not
include them.

## Run it

```sh
npm test                                   # the generators' checks
npm run bench:app -- --features=1000      # every app lane at 1,000 features
npm run bench:app -- --lanes=app-dx-styles,app-linaria --features=250 --rounds=1
```

The method is the main bench's: install, settle, one warm-up build per lane, interleaved
rounds of a cold and a warm build, sizes, first paint and render parity, here against the
`app-dx-styles` lane. A lane whose build runs longer than `--build-timeout` (900 s by
default) leaves the run and is listed as timed out. Options go after `--` in `npm run`; the
bench stops on an unknown option, an unknown lane, or a flag that npm kept for itself, so a
mistyped size flag cannot fall back to the default size.

## Parameters

Generated deterministically from these parameters (same parameters, same files):

| Parameter | Flag | Default | Meaning |
| --- | --- | ---: | --- |
| F | `--features` | 2000 | Feature components |
| R | `--rules` | 2 | Style rules of an ordinary feature |
| K | `--dense-every` | 100 | Every K-th feature is dense |
| RD | `--dense-rules` | 150 | Style rules of a dense feature |
| G | `--groups` | 30 | Token barrel groups |
| D | `--depth` | 5 | Re-export chain depth per group |
| M | `--logic` | 5.5 · F | Ordinary (non-style) modules |
| C | `--fields` | 40 | Runtime fields a feature maps |
| V | `--fresh` | 0 | Percent of the features' free declarations that take a value of their own |
| B | `--responsive` | 0 | Percent of the features' own rules with variants under two `@media` ranges |

At the defaults: 2,000 feature modules with 6,960 style rules, 150 barrel modules and
11,000 logic modules on top of the design system. V and B at 0 give the same files as before
they existed.

### Fresh values (V)

At V = 0 every value a feature declares comes from the design system: a token, or one of a few
keywords and numbers (`block`, `0.9`, `underline`). So most declarations repeat across features,
which is the best case for an atomic model, where a repeated declaration is one shared class.
At V > 0 each free declaration (any property but `display` and `text-decoration-line`, states
included) takes, with probability V %, a value no other declaration in the scene has: a length
in hundredths of a pixel, a colour, a font weight, a line height or an opacity of its own. That
is the worst case for sharing; real one-off values repeat now and then. The levels the sweep
measures are 0, 10, 25 and 50, chosen before any measurement: 0 is a strictly tokenized
application, 50 one where half of the values are ad hoc.

### Responsive variants (B)

The scene has no `@media` at B = 0. At B > 0 each own rule of a feature (every rule but rule 1,
the merged margins) gets, with probability B %, a value for one property under two ranges that
do not overlap, `(48rem <= width < 80rem)` and `(width >= 80rem)`: one of its paddings, its gap
or its font size, from the design system's tokens. The ranges do not overlap because the atomic
output of dx-styles has no order between two `@media` of one property that do; its
documentation asks a mobile-first cascade of `min-width` queries to be written so. Only the
dx-styles generator writes these variants, so B > 0 runs only in `app-dx-styles`,
`app-dx-styles-atomic` and their sweep variants; any other lane stops the run. The sweep
measures B = 0 and B = 25.

Fresh values and responsive variants come from random streams of their own, drawn feature by
feature: a scene of 2,250 features has the 2,000 features of a scene of 2,000, values and
variants included (only the logic modules a feature imports depend on F).

## What each lane builds

Every app lane's `src/` has four layers:

1. **Design system:** the main scene as the library's generator writes it, unchanged except
   that the element a feature extends accepts the feature's class: one line of `src/ui.ts` in
   the class-based lanes (`ui.node` appends a `className` it is given), and in Compiled each
   component passes a `className` next to its `css` prop (see below).
2. **Token barrels** (`src/tokens/`): for each of G groups a chain of D modules, each
   re-exporting the previous one, the first re-exporting the design system's token module.
   A feature imports its tokens from the last module of its group.
3. **Features** (`src/features/f-<i>.tsx`): a React component that maps C runtime fields and
   renders a root, a title, a body, one design-system element and, in a dense feature, one
   item per extra rule. Rule 0 styles the root, rule 1 (margins only) is merged onto the
   design-system element, the others style the items.
4. **Logic** (`src/logic/m-<i>.ts`): M ordinary modules in a binary import tree; each feature
   imports two or three of its leaves, so every module is part of the build.

The page renders every feature once in a grid.

| Library | Feature styles | Tokens | Merged onto the design-system element |
| --- | --- | --- | --- |
| dx-styles | `css()` in the feature's `.tsx` | barrel chain to the token contract | `className` through `ui.node` |
| Linaria | `css` in the feature's `.tsx` | barrel chain to the evaluated `t` object | `className` through `ui.node` |
| vanilla-extract | `style()` in a sibling `f-<i>.css.ts` (not allowed in `.tsx`) | barrel chain to the theme contract | `className` through `ui.node` |
| Panda | `css()` in the feature's `.tsx` | token paths in the style objects, no barrels | `className` through `ui.node` |
| StyleX | `stylex.create` in the feature's `.tsx` | the `defineVars` module, imported directly, no barrels | `className` through `ui.node` |
| Compiled | `css()` on the `css` prop in the feature's `.tsx` | barrel chain to the `t` object | `styled(Component)` |
| Emotion | `@emotion/styled` objects in the feature's `.tsx` | barrel chain to the `t` object | `styled(Component)` |
| styled-components | template literals in the feature's `.tsx` | barrel chain to the `t` object | `styled(Component)` |
| next-yak | template literals in the feature's `.tsx` | `var()` in the templates (they must be static), no barrels | `styled(Component)` |
| CSS Modules | a sibling `f-<i>.module.css` | `var()` in CSS, no barrels | `className` through `ui.node` |

The merged rule sets only margins, which no design-system recipe sets, so the result does not
depend on how a library orders merged classes.

Two libraries needed more than the table's idiom:

- **StyleX** names each `defineVars` variable after the file it is imported through. Through a
  re-export chain (`.stylex.ts` files included) the features referred to variables that
  nothing defines, and their token declarations fell away without an error. Its features
  import the token module directly.
- **Compiled** compiles `<article css={…} {...props} />` to props whose `className` is
  replaced by the `css` prop's classes, so the main scene's components drop a class they are
  given and `styled(Component)` could not add one. In the app lane each component takes
  `className` and passes it next to its `css` prop, which Compiled merges. Compiled resolves
  the tokens through the barrels statically (no runtime variables in its CSS).

Render parity is checked against `app-dx-styles`. Two lanes differ, both through a collision of
short class names:

- **Compiled** differs on elements whose color hits its default class-hash collision
  (`danger600` and `info800`), as on the main scene: 243 elements at 2,000 features.
- **CSS Modules** differs on 13 elements at 2,000 features. Vite 8.3.5 names a CSS Modules class
  `_<local name>_<hash>_<line>` (the default of the postcss-modules it bundles), where the hash
  is the first five base-36 digits of a hash of the file's CSS and the file's path is not part
  of the name. Every feature file uses the same local names on the same lines, so two files whose
  hashes share those five digits define the same classes: at 2,000 features
  `f-1768.module.css` and `f-1880.module.css` do, and the elements of feature 1,768 get the rules
  of feature 1,880. The lane keeps Vite's default naming, as an application would. With the
  scene's uniform names and lines, the chance of at least one such pair is about 0.5% at 250
  feature files, 8% at 1,000 and 27% at 2,000.

The app lanes are `app-<library>`, `app-dx-styles-atomic` (dx-styles with
`processors.dxStyles.output: "atomic"`) and `app-wyw-dx<dx>-wyw<wyw>` for the dx-styles ×
wyw-in-js series (per-component modules). Each one installs from the lockfile of its main-scene
lane, with the same packages.

First paint of the app scene moves between runs more than it differs between most lanes. In the
run of 2026-12-02 the dx-styles and vanilla-extract lanes painted either near 524 ms or near
564 ms from one load to the next, and the bundle of dx-styles 1.6.0 on wyw-in-js 2.7.2, byte for
byte the same in both runs, painted at 524 ms (median) on 2026-11-23 and at 558 ms on
2026-12-02. Compare the first paint of app lanes only within one run, and only where the
difference is larger than that spread.

## Size sweep

`npm run bench:sweep` builds the two dx-styles models across sizes and both parameters, one
build per point (sizes do not depend on the load, so the sweep needs no quiet machine). Its
results go to `results/<time>-sweep.{json,md}`. The points, fixed before the first measurement:

- lanes `app-dx-styles` and `app-dx-styles-atomic`, with Vite's default CSS minifier
  (lightningcss); at B = 25 also with `build.cssMinify: "esbuild"`, which the dx-styles
  documentation advises for atoms inside at-rules (lanes `app-dx-styles-esbuild` and
  `app-dx-styles-atomic-esbuild`, the same packages plus esbuild);
- F = 250, 500, …, 2,000;
- V = 0, 10, 25, 50, each at B = 0 and at B = 25.

For every point: JS, CSS and their sum, raw, gzip and brotli; the number of style rules in the
CSS (atoms in the atomic lane); the CSS file's hash; and, against the point with the next smaller
F of the same series, how many rules (a selector with its body, inside its at-rules) and how
many bytes of them appeared and disappeared. Two probes at F = 2,000, V = 0 and V = 25, B = 0
measure the same against the F = 2,000 point: one feature added (F = 2,001, M kept at 11,000)
and one value changed (in feature 1,000, the first free declaration of rule 0 moves to the next
value of its design-system list). Render parity of the atomic lane against the semantic one is
checked at F = 1,000 for every level other than V = 0, B = 0, at a window 1,440 px wide and, at
B = 25, also 1,024 and 640 px wide (each range active, and neither).
