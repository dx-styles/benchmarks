# dx-styles benchmarks

Build time, bundle size, first paint and render parity of [dx-styles](https://dx-styles.dev),
eight other CSS-in-JS libraries and plain CSS Modules, all on one generated scene; plus the build of dx-styles
across [wyw-in-js](https://github.com/Anber/wyw-in-js) releases, the engine it compiles with. A second,
application-scale scene and a size sweep of the two dx-styles output models are described in
[app/README.md](./app/README.md).

The numbers of the last run are in [RESULTS.md](./RESULTS.md). This file explains what they
measure and how to reproduce them.

## Run it

```sh
npm ci
npx playwright install chromium
npm run bench
```

Node 24 or newer. A full run installs 33 lanes (about 3 GB under `work.noindex/`), waits 90 s,
and then builds and loads them, about 10 minutes on the machine below; it writes `results/<time>-market.{json,md}`,
`results/<time>-wyw.{json,md}` and `RESULTS.md`. `npm run bench:market` and `npm run bench:wyw`
run one half; `npm run bench:diag` runs the diagnostic lanes next to the lanes they explain.
Options: `--rounds=7`, `--fcp=10`, `--max-load=8`, `--no-install` (reuse installed lanes),
`--lanes=<id,…>`. The app scene has `npm run bench:app` and `npm run bench:sweep`
([app/README.md](./app/README.md)).

## The scene

For a separate webpack watcher workload focused on shared-dependency invalidation,
see [Fibrous](./incremental/fibrous/README.md). It includes cold builds, leaf/batch edits,
shared-token and composition edits, plus WYW action traces and a webpack concurrency
experiment. It has its own pinned pnpm installation and does not participate in the
Vite market rankings above.

Everything is generated from one description in `scene/`, so every library renders the same
page with the same design:

- **Tokens** (`scene/tokens.ts`): 104 tokens — six hues of ten steps each, semantic colors,
  spacing, radii, type, shadows and durations.
- **Catalog** (`scene/catalog.ts`): 45 structural slots and 34 recipe families (button, icon
  button, tab, chip, badge, tag, alert, toast, card, input, select, avatar, menu item, …) with
  **1,308 variants** in total, mostly intent × appearance × size. Each family exposes its
  combinations as one variant axis, so every library emits one rule per combination and none can
  shrink the catalog through compound variants.
- **Page** (`render/App.tsx`): an issue-tracker screen (sidebar, toolbar, 120 cards, table,
  form, dialog) and a gallery that renders every variant once: 3,642 elements.
- **Generators** (`generators/`): one per library, writing idiomatic code for it: its own token
  layer, its own API, its documented Vite integration. The styles live in 41 modules (one per
  component family plus a few layout modules) that import one shared token module.

| Lane | Version | Token layer | Styles | Build |
| --- | --- | --- | --- | --- |
| dx-styles | 1.7.0 | `createTokenContract` + `createTheme` | `css`, `recipe` | `@wyw-in-js/vite` 2.7.2 |
| dx-styles, atomic | 1.7.0 | the same | the same, with `processors.dxStyles.output: "atomic"` | `@wyw-in-js/vite` 2.7.2 |
| Linaria | 8.3.0 | CSS variables on the app root, an evaluated JS object | `css` (a class per variant) | `@wyw-in-js/vite` 2.7.2 |
| vanilla-extract | 1.21.3 | `createThemeContract` + `createTheme` | `style`, `recipe` | `@vanilla-extract/vite-plugin` 5.2.6 |
| Panda | 2.4.0 | config tokens | `css`, `cva` | `panda codegen` + PostCSS, with `@pandacss/preset-base` |
| StyleX | 0.19.1 | `defineVars` | `stylex.create`, `stylex.props` | `@stylexjs/unplugin` |
| Compiled | 2.0.0 | CSS variables on the app root | `css`, `cssMap`, `css` prop | `@compiled/vite-plugin` 2.0.4, extraction on |
| Emotion | 11.14 | CSS variables on the app root | `@emotion/styled` objects | none (runtime) |
| styled-components | 6.6.0 | CSS variables on the app root | template literals | none (runtime) |
| next-yak | 9.10.3 | CSS variables on the app root | template literals, `css` per variant | `next-yak/vite` |
| CSS Modules | — | CSS variables on the app root | `.module.css` | Vite |

The two dx-styles lanes build the same source with the same packages. The default output gives
each `css` block and recipe variant a class of its own; the atomic output, new in dx-styles 1.6.0,
splits the declarations into one class per property and value, shared by every rule that uses
them, and composes those classes at run time. Linaria runs on the same engine as dx-styles
(wyw-in-js 2.7.2), so its lane is a gauge of what the shared engine costs, not a competitor. CSS
Modules is the baseline with no CSS-in-JS at all.

## Lanes and method

- **One lane per setup.** Each lane (`harness/lanes.ts`) is a standalone Vite 8.3.5 + React
  19.3.1 project under `work.noindex/<lane>/` with exact pins, its committed lockfile
  (`locks/<lane>.json`) and its own `node_modules`, installed with `npm ci`. The whole wyw-in-js
  stack is pinned through `overrides` (its packages are not versioned in lockstep, so each release
  has its own set), and `npm ls` asserts that every pinned package has exactly one installed
  version.
- **Release age.** Third-party versions are the newest that were at least 7 days old when the
  lanes were pinned (2026-11-06), transitive ones included (`npm run check-release-age` checks
  every lockfile). Exempt: dx-styles, `@wyw-in-js/*` and `@linaria/*`, the measured engine and its
  products, and the browser-data packages `caniuse-lite` and `electron-to-chromium`.
- **Same build everywhere.** Every lane uses the same Vite config (`harness/prepare.ts`); only the
  styling plugin differs.
- **Order.** All lanes are installed in one session, then the harness waits 90 s, does one
  unrecorded warm-up build per lane, and runs 7 rounds. A round builds every lane cold and then
  warm, forward on even rounds and backward on odd ones. It starts only once the 1-minute load
  average is under 8, and every sample records the load.
- **Cold and warm.** A cold build first deletes `dist/`, the Vite cache and the library's
  generated files (Panda's `styled-system/`), and includes Panda's codegen. A warm build is the
  same build again with those in place. Times are wall clock around the Vite process; the tables
  give the median and the minimum.
- **Size.** The JS and CSS assets of `dist/`, raw and gzip -9. Runtime libraries ship their CSS
  inside the JS.
- **First paint.** Headless Chromium (Playwright) loads each built page from a local server in a
  fresh context and reads `first-contentful-paint` and `largest-contentful-paint`: 10 loads per
  lane after a warm-up, interleaved across lanes.
- **Render parity.** On the warm-up load the harness reads 26 computed properties (colors,
  borders, radii, padding, gap, type, shadow, opacity, outline, width, height, …) of every
  element and compares them with the dx-styles lane: at rest, and again in each of the
  `:hover`, `:active`, `:focus-visible` and `:disabled` states. A state is switched on for the
  whole page by rewriting its pseudo-class in the style rules, so the check reads the styles
  the state applies without moving a pointer or the focus.

## dx-styles across wyw-in-js releases

The `wyw` half builds the dx-styles scene on wyw-in-js 2.3.0, 2.4.4, 2.5.1, 2.6.0 and 2.7.1 with
dx-styles 1.3.0 (the release whose range accepts all of them), and adds dx-styles 1.4.1 on 2.4.4
and 2.7.1, dx-styles 1.5.0 on 2.7.1 and 2.7.2, and dx-styles 1.6.0 and 1.7.0 on 2.7.2 (1.5.0
requires 2.7.1, 1.6.0 and 1.7.0 require 2.7.2). Each combination runs in two layouts: the
per-component modules above, and all styles in one module.

## What the run of 2026-12-02 shows

Full tables: [RESULTS.md](./RESULTS.md). Apple M3 Max, 16 cores, macOS 26.6.2, Node 24.4.1;
medians of 7 warm builds, percentages from the unrounded medians.

- **dx-styles across wyw-in-js releases.** With dx-styles 1.3.0 and per-component modules the
  build takes 1.33 s on wyw-in-js 2.3.0, 1.24 s on 2.4.4, 0.82 s on 2.5.1, 0.62 s on 2.6.0 and
  0.62 s on 2.7.1; with one styles module, 1.84 s → 1.67 → 1.25 → 0.72 → 0.72 s. Every step but
  2.6.0 → 2.7.1 is outside the noise (the ranges do not overlap). Each dx-styles release builds
  a byte-identical bundle on every wyw-in-js release.
- **dx-styles 1.4.1 on 2.4.4 → 1.7.0 on 2.7.2:** 1.22 s → 0.62 s (−49%) with per-component
  modules, 1.69 s → 0.75 s (−56%) with one module. The gain comes from the engine: on one
  wyw-in-js release the dx-styles releases build in the same time (on 2.7.1, 1.4.1 and 1.5.0 in
  0.62 s per component and 0.71 and 0.72 s in one module; on 2.7.2, 1.5.0, 1.6.0 and 1.7.0 in
  0.62 s per component and 0.77, 0.76 and 0.75 s in one module). wyw-in-js 2.7.2 builds the
  one-module layout about 6% slower than 2.7.1 (0.72 → 0.77 s with dx-styles 1.5.0, the ranges
  touch) and per-component modules in the same time.
- **Libraries (warm build):** styled-components 0.16 s, Emotion 0.16 s, Panda 0.22 s, next-yak
  0.28 s, vanilla-extract 0.49 s, CSS Modules 0.60 s, dx-styles 0.62 s, dx-styles atomic 0.89 s,
  Linaria 1.76 s, StyleX 1.90 s, Compiled 5.21 s.
- **The atomic output of dx-styles** ships 90.0 KB gzip in total against 99.6 KB for the default
  output (−9.6%): its CSS is 62.9 KB raw and 6.2 KB gzip against 382.3 and 19.6 KB, while its JS,
  which carries the class lists, is 445.0 KB raw and 83.8 KB gzip against 295.2 and 80.0 KB. It
  builds in 0.89 s against 0.62 s (+44%) and paints first at 160 ms against 152 ms. Both render
  the same.
- **The Linaria lane** runs on the same engine as dx-styles, wyw-in-js 2.7.2. Its gap comes from
  the token model of the port: its styles interpolate tokens from a JS object that the engine
  evaluates for each of the 41 style modules, while dx-styles declares a token contract that its
  processors resolve without evaluation. Written as static CSS variables, the same Linaria scene
  builds in 0.34 s with an output of the same size (`npm run bench:diag`).
- **wyw-in-js worker threads** (`parallel`, experimental since 2.6.0, measured on 2.7.2 with
  `npm run bench:diag`) pay off where the engine evaluates a lot in every module: the Linaria
  lane goes from 1.78 s to 1.02 s. Elsewhere they give little or cost time: dx-styles with
  per-component modules 0.62 s → 0.54 s (−13%), with one styles module 0.74 s → 0.96 s (one
  file cannot be split across workers), Linaria with static CSS variables 0.34 s → 0.39 s.
  Eight workers do no better than the default four (min(4, cores − 1)). The output is
  byte-identical with and without workers.
- **Render parity:** every lane but Compiled renders all 3,642 elements with the same computed
  styles as dx-styles, at rest and in each of the four states. With its default class hash,
  Compiled 2.0.0 gives two atomic declarations,
  `color: var(--tk-color-danger600)` and `color: var(--tk-color-info800)`, the same class name, so
  5 elements get the wrong color (a known issue,
  [atlassian-labs/compiled#1423](https://github.com/atlassian-labs/compiled/issues/1423)); with
  its opt-in `collisionResistantHash`
  ([atlassian-labs/compiled#1920](https://github.com/atlassian-labs/compiled/pull/1920)) it
  renders the same as the others.

## The app scene

The same libraries build an application of 2,000 feature components with styles next to their
code, token re-export barrels and 11,000 ordinary modules
([app/README.md](./app/README.md), results in `results/<time>-app.md`). In the run of
2026-12-02 (warm build): Emotion 0.99 s, styled-components 1.00 s, next-yak 1.69 s, CSS Modules
2.69 s, Panda 3.32 s, vanilla-extract 4.20 s, dx-styles 9.68 s, dx-styles atomic 10.28 s, StyleX
10.72 s, Linaria 12.04 s, Compiled 33.58 s. Across wyw-in-js releases dx-styles goes from 36.07 s
(1.4.1 on 2.4.4) to 9.77 s (1.7.0 on 2.7.2), −73%.

The atomic output keeps its CSS at about 85 KB raw from 250 to 2,000 features, where the default
output grows from 495 KB to 1,368 KB; with the class lists in its JS, the whole bundle at 2,000
features is 3.2% smaller in gzip and 14.9% smaller in brotli. That holds while the styles reuse
the design system's values. The size sweep (`npm run bench:sweep`, results in
`results/<time>-sweep.md`) gives each free declaration a value of its own with a set probability:
at 10% the atomic bundle is level in gzip (+0.4%) and 7.4% smaller in brotli, at 25% it is larger
in both (+5.9% and +2.4%), at 50% by 15–19%.

## Where dx-styles does not win

- **Build time.** The runtime libraries do no build-time extraction (styled-components 0.16 s,
  Emotion 0.16 s); Panda (0.22 s), next-yak (0.28 s) and vanilla-extract (0.49 s) build faster
  than dx-styles (0.62 s), and CSS Modules with no library at all (0.60 s) is level with it.
  Linaria with static CSS variables (0.34 s) shows what the dx-styles processors (token
  contract, recipes) cost on top of the shared engine: about 0.3 s on this scene. The atomic
  output adds another 0.27 s.
- **Size.** dx-styles ships 99.6 KB gzip in total, more than the atomic engines (Compiled
  88.7 KB, StyleX 89.5 KB, Panda 93.8 KB), Emotion (93.5 KB), vanilla-extract (94.9 KB),
  next-yak (96.3 KB) and styled-components (97.2 KB). Its CSS is 382 KB raw against 314 KB for
  vanilla-extract, which hashes its token variable names; dx-styles keeps them readable
  (`--tk-color-accent600`) because they are the theming contract. Its atomic output (90.0 KB) is
  close to StyleX (89.5 KB) and Compiled (88.7 KB), not smaller.
- **First paint.** dx-styles (152 ms) is level with CSS Modules and Linaria (148 ms each) and
  vanilla-extract (150 ms), not ahead of them; its atomic output paints at 160 ms, like next-yak;
  the runtime libraries paint later (196–200 ms).

## Changes since the first published run

The first run, of 2026-11-06, stays in `results/` (`2026-11-06-*`), and so does the run of
2026-11-10 (`2026-11-10-*`), the last one published before the app scene.

- **The Panda lane is corrected.** In the first run it was built without its state rules. The
  generated config named no preset, and without one Panda 2.4.0 defines no conditions: every
  `_hover`, `_active`, `_focusVisible` and `_disabled` block was dropped without a warning. The
  parity check compared resting styles only and did not see it. The config now loads
  `@pandacss/preset-base` and the check covers the four states. Panda's warm build measures
  0.21 s in both runs, while the other library lanes were 4–14% slower in the first run; its
  output went from 89.2 KB to 93.8 KB gzip.
- **Times moved with the session.** Across the wyw-in-js series the builds of the first run
  were 7–15% slower. For dx-styles 1.4.1 on 2.4.4 → 1.5.0 on 2.7.1 it measured 1.34 s → 0.68 s
  (−49%) with per-component modules and 1.79 s → 0.78 s (−56%) with one module.
- **Since the run of 2026-11-10** the dx-styles and Linaria lanes run on wyw-in-js 2.7.2 and
  dx-styles on 1.7.0, the atomic lane is new, and the series has three more points (1.5.0, 1.6.0
  and 1.7.0 on 2.7.2).

## Caveats

- One machine, one scene. Build times are wall clock and move with the machine's load; compare
  lanes within one run, not across runs or machines.
- The scene is generated: it is large and regular on purpose, which is not how every app looks.
- First paint is measured on a fast local machine with no throttling; at this size it is
  dominated by React rendering the page.
