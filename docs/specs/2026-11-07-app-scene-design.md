# App-scale scene: design

Status: implemented in `app/` and `harness/`. [app/README.md](../../app/README.md) describes the
scene as it is now, with the parameters added later (fresh values, responsive variants) and the
size sweep.
Date: 2026-11-07.

## Why

The published scene (104 tokens, 34 recipe families, 1,353 rules) packs its styles into 41
pure style modules: 47 source files per lane. wyw-in-js pays mostly per module (shake,
evaluate, extract), so a dense, small module graph flatters it, and none of the lanes sees what
a real application has around its styles: component code in the same file, token barrels,
thousands of ordinary modules.

The fibrous workload of dx-styles/benchmarks#1 (2,000 style modules, 6,960 templates, 11,000
ordinary modules, five-level re-export chains) showed that shape. This scene brings its
structure, not its code, into our generators, so that every library builds an application of
that size in its own idiom.

Two uses, one scene:

- the library comparison at application scale (all ten lanes), and
- a workload for wyw-in-js engine work (the dx-styles × wyw-in-js series on the same scene).

## Decisions taken (2026-11-07)

- A separate project next to the current bench in the same repository; the current scene,
  its lanes and its published results stay exactly as they are.
- Full builds only (cold and warm, as now). Watcher rebuilds are a second stage with its own
  spec, built on this scene and on the edit scenarios of #1, which stays open until then.
- Scene size is a parameter; the size of a public run is chosen after a probe.
- Own scene and generators under `app/`, shared harness (lanes, pins, lockfiles, method,
  report).
- Not carried over from fibrous: arithmetic on evaluated JS token objects (Linaria's token
  model, already measured by `diag-linaria-static-vars`) and class composition through a
  selector (`&.${base}`, which StyleX, Panda and Compiled do not support). Composition is the
  merge of a design-system class and a feature class on one element, which every library does:
  class-based libraries merge through `ui.node`, which in app lanes appends a `className` it is
  given; component libraries (Compiled, Emotion, styled-components, next-yak) extend the
  design-system component with their own `styled(Component)`. The merged rule sets only
  margins, which no design-system recipe sets, so the result does not depend on how a library
  orders merged classes.

## Non-goals

- Replacing the current scene or changing its numbers.
- Watch mode, HMR, edit scenarios (stage 2).
- Reproducing any private application; the parameters default to the fibrous fixture, nothing
  is calibrated against outside measurements.
- New lanes, new versions, new pins.

## Scene

Generated deterministically from parameters (a seeded PRNG; same parameters, same files).

| Parameter | Flag | Default | Meaning |
| --- | --- | ---: | --- |
| F | `--features` | 2000 | Feature components |
| R | `--rules` | 2 | Style rules of an ordinary feature |
| K | `--dense-every` | 100 | Every K-th feature is dense |
| RD | `--dense-rules` | 150 | Style rules of a dense feature |
| G | `--groups` | 30 | Token barrel groups |
| D | `--depth` | 5 | Re-export chain depth per group |
| M | `--logic` | 11000 | Ordinary (non-style) modules |
| C | `--fields` | 40 | Runtime fields a feature maps |

Four layers in each lane's `src/`:

1. **Design system.** The current scene as the library's current generator writes it
   (`src/styles/*`, `src/ui.ts`, `src/catalog.gen.ts`, `src/check.ts`), unchanged except that
   the element a feature extends accepts the feature's class: one line of `src/ui.ts` in the
   class-based lanes (`ui.node` appends a `className` it is given), and in Compiled each
   component takes `className` and passes it next to its `css` prop (amended 2026-11-08:
   Compiled compiles `<tag css={…} {...props} />` so that the `css` classes replace a passed
   `className`, and `styled(Component)` could not add its class).
2. **Token barrels** (`src/tokens/`). For each of G groups a chain of D modules, each
   re-exporting the previous one, the first re-exporting the design-system token module
   (`t`, `theme`, vars). A feature imports its tokens from the last module of its group
   (group = feature index mod G). Libraries whose tokens are not JS values (Panda: token paths
   in style objects; next-yak: `var()` in its static templates; CSS Modules: `var()` in CSS)
   have no barrels; the README says so.
3. **Features** (`src/features/f-<i>.tsx`). A React component that maps C runtime fields of
   its props (like the `render` of fibrous) and renders a small subtree: a root element, a
   title, a body, one design-system element and, in a dense feature, one item per extra rule.
   Its styles: R rules (RD for every K-th feature), drawn from the scene's tokens and literals,
   with the existing pseudo-class states: rule 0 on the root, rule 1 (margins only) merged onto
   the design-system element (a recipe whose tag is not a form, list or table element), the
   rest on the items. The rules use the existing `Rule` model, so the rule emitters of
   `generators/common.ts` apply. Feature i imports the logic leaves whose leaf number k has
   k mod F = i (two or three at M = 5.5 · F; leaf i mod L when there are fewer leaves L than
   features), so every logic module is reachable from the page.
4. **Logic** (`src/logic/m-<i>.ts`). M ordinary modules in a binary import tree (module i
   imports module ⌊(i − 1)/2⌋), each exporting a value and a function with C fields.

The page (`src/App.tsx`, generated) renders every feature once in a grid. First paint and
render parity are measured on it as now.

Where the styles of a feature live follows the library:

| Library | Feature styles | Tokens |
| --- | --- | --- |
| dx-styles | `css` / `cx` in the feature's `.tsx` | barrel chain to the token contract |
| Linaria | `css` in the feature's `.tsx` | barrel chain to the evaluated `t` object |
| vanilla-extract | sibling `f-<i>.css.ts` (`.tsx` is not allowed) | barrel chain to the theme contract |
| Panda | `css()` in the feature's `.tsx` | token paths, no barrels |
| StyleX | `stylex.create` in the feature's `.tsx` | direct import of the `defineVars` module, no barrels: StyleX names a variable after the file it is imported through, so through a barrel it referred to undefined variables (found 2026-11-08) |
| Compiled | `css` in the feature's `.tsx` | barrel chain to the `t` object |
| Emotion | `@emotion/styled` in the feature's `.tsx` | barrel chain to the `t` object |
| styled-components | template literals in the feature's `.tsx` | barrel chain to the `t` object |
| next-yak | template literals in the feature's `.tsx` | `var()` in the templates (they must be static), no barrels |
| CSS Modules | sibling `f-<i>.module.css` | `var()` in CSS, no barrels |

## Code layout

- `app/scene.ts`: the parameters, the PRNG, and the scene model (features with their rules,
  token usage, group and logic leaf; logic tree shape). Pure data.
- `app/emit.ts`: what is the same for every library (logic modules, the page, the feature's
  runtime code).
- `app/generators/<lib>.ts`: per library, `generate(scene, options)`: calls the library's
  current `generators/<lib>.ts` for the design system, then writes the barrels and features
  in the library's idiom.
- `app/*.test.ts`: `node --test` checks: determinism, counts equal parameters, every token
  reference exists, every feature's group and leaves exist, every logic module is reachable;
  the emitters; each generator's files and style counts; the app lanes and their lockfiles.

## Harness changes

- `Lane` gets `scene?: "small" | "app"` (absent means `small`, so every current lane is
  untouched) and `lock?: string` (the lockfile to use; app lanes use their market lane's).
- App lanes: `app-<lib>` for the ten libraries, `app-wyw-dx<dx>-wyw<wyw>` for the series in the
  per-component layout (the one-module layout has no meaning here). Group `app`.
- `prepare.ts`: for an app lane, the generator is `app/generators/<lib>.ts`, the page is the
  generated `App.tsx` instead of `render/App.tsx`, and the lockfile is `lane.lock`.
- `cli.ts`: command `app` (`npm run bench:app`), the scale flags above, the scale recorded in
  the results JSON; results in `results/<time>-app.{json,md}`; `RESULTS.md` and `summary` are
  not touched. The method (settle, warm-up, interleaved rounds, load gate, cold/warm, size,
  first paint, parity) is the current one. `--build-timeout` (seconds, 900 by default for
  `app`, off elsewhere): a lane whose build exceeds it is reported as timed out and leaves
  the run. Unknown options are rejected, so a mistyped scale flag cannot fall back to the
  default size.
- `cli.ts hashes --against=<results files>`: rebuild every lane listed in those results and
  compare its output hash with the recorded one.

## Verification

1. The current scene is unchanged: after the harness change, `hashes` rebuilds every current
   lane and matches each output hash with the runs of 2026-11-06; lockfiles unchanged.
2. `node --test app/` passes.
3. Every app lane builds at each probe size, and every lane renders all elements with the
   same computed styles as dx-styles (the existing parity check); the only expected exception
   is Compiled with its default class hash (the known collision: danger600 and info800 share
   a value hash, so `color` and `background-color` classes collide).
4. `npm run check-release-age` still passes (no new lockfiles).

## Probe (before any full run)

One round, cold and warm, of the ten library lanes plus dx-styles 1.4.1 on wyw-in-js 2.4.4 and
dx-styles 1.5.0 on 2.7.1, at F = 250, 1,000 and 2,000 (M = 5.5 · F, the other parameters at
their defaults). Output: a table of build times per lane and size, the estimated length of a
full run (all app lanes, 7 rounds) per size, and a recommended size for the reviewed run.

## Risks

- **StyleX and re-exported vars.** StyleX resolves `defineVars` imports statically; a barrel
  may not be accepted. Fallback: direct import, noted in the README.
- **Run time.** Compiled took 5.9 s on the small scene; at F = 2000 it may take minutes. The
  probe decides the size; a lane that exceeds a time limit is reported as such, not dropped
  silently.
- **Panda scanning.** `include: ./src/**` makes Panda scan every file, logic modules included.
  That is what an application pays and stays as is.
- **Disk.** About 13,000 source files per lane, 18 app lanes; `work.noindex/` grows, still
  disposable.
- **Parity at scale.** The fingerprint reads 22 properties of every element; with ~10,000
  elements this takes longer but stays within one page load.

## Stage 2 (not in this spec)

Watcher rebuilds on this scene: edits of one, ten, a hundred and a thousand features, a group
barrel, the token root, a design-system module; invalidation assertions as in #1.
