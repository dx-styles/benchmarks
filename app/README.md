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

At the defaults: 2,000 feature modules with 6,960 style rules, 150 barrel modules and
11,000 logic modules on top of the design system.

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

Render parity is checked against `app-dx-styles`. Compiled differs on elements whose color
hits its default class-hash collision (`danger600` and `info800`), as on the main scene.

The app lanes are `app-<library>` and `app-wyw-dx<dx>-wyw<wyw>` for the dx-styles × wyw-in-js
series (per-component modules). Each one installs from the lockfile of its main-scene lane,
with the same packages.
