/**
 * Lanes: one directory per measured setup, each with its own package.json (exact
 * pins), lockfile and node_modules, so a lane's library resolves only its own
 * dependency tree and lanes can be interleaved without reinstalling.
 *
 * Third-party versions were the newest published at least 7 days before the lanes
 * were pinned (2026-11-06). dx-styles, @wyw-in-js/* and @linaria/* are exempt: they
 * are the measured engine and its own products, published from reviewed commits.
 */
import type { Layout } from "../generators/common.ts";

export const PINNED_ON = "2026-11-06";

export const BASE_DEPS = {
  react: "19.3.1",
  "react-dom": "19.3.1",
  vite: "8.3.5",
  "@vitejs/plugin-react": "6.1.2",
};

/**
 * The published package set of each wyw-in-js release (transform version), read from
 * the registry: the packages are not versioned in lockstep, and they pin each other
 * exactly, so the whole set is overridden together.
 */
export const WYW: Record<string, Record<string, string>> = {
  "2.3.0": { transform: "2.3.0", "processor-utils": "2.3.0", shared: "2.3.0", vite: "2.3.0" },
  "2.4.4": { transform: "2.4.4", "processor-utils": "2.4.1", shared: "2.4.0", vite: "2.4.4" },
  "2.5.1": { transform: "2.5.1", "processor-utils": "2.5.0", shared: "2.5.0", vite: "2.5.1" },
  "2.6.0": { transform: "2.6.0", "processor-utils": "2.6.0", shared: "2.6.0", vite: "2.6.0" },
  "2.7.1": { transform: "2.7.1", "processor-utils": "2.7.1", shared: "2.7.1", vite: "2.7.1" },
  "2.7.2": { transform: "2.7.2", "processor-utils": "2.7.2", shared: "2.7.2", vite: "2.7.2" },
};

/**
 * Third-party packages that a wyw-in-js release requires in a range with no release as old
 * as the release-age rule asks (wyw 2.7.2 moved to minimatch ^11.0.5, published 2026-11-05),
 * and their own dependencies: held at the oldest release each range accepts, as part of the
 * measured engine's dependency floor (`release-age.ts` exempts exactly these versions).
 */
export const ENGINE_FLOORS: Record<string, Record<string, string>> = {
  "2.7.2": { "minimatch@^11": "11.0.5", "@isaacs/nonrecursive-glob-match@^1": "1.1.0", "brace-expansion@^5": "5.0.12" },
};

const wywStack = (version: string): { deps: Record<string, string>; overrides: Record<string, string> } => {
  const set = WYW[version];
  if (!set) throw new Error(`no package set for wyw ${version}`);
  const overrides = Object.fromEntries(Object.entries(set).map(([name, v]) => [`@wyw-in-js/${name}`, v]));
  return { deps: { "@wyw-in-js/vite": set.vite! }, overrides };
};

/**
 * Transitive packages whose newest in-range release was younger than the rule allows
 * when the lanes were pinned, held at the newest older release of the same major
 * (`npm run check-release-age` lists them). Applied to every lane; npm ignores an
 * override for a package a lane does not have.
 */
export const AGE_PINS: Record<string, string> = {
  "@babel/core@^7": "7.29.7",
  "@babel/generator@^7": "7.29.12",
  "@babel/helper-compilation-targets@^7": "7.29.7",
  "@babel/helper-module-transforms@^7": "7.29.7",
  "@babel/helper-string-parser@^7": "7.29.11",
  "@babel/helpers@^7": "7.29.10",
  "@babel/parser@^7": "7.29.12",
  "@babel/parser@^8": "8.0.10",
  "@babel/runtime@^7": "7.29.10",
  "@babel/traverse@^7": "7.29.12",
  "@babel/types@^8": "8.0.10",
  "@napi-rs/wasm-runtime@^1": "1.2.6",
  "baseline-browser-mapping@^2": "2.11.34",
  "enhanced-resolve@^5": "5.26.0",
  "is-core-module@^2": "2.17.0",
  "node-releases@^2": "2.0.61",
  "resolve@^1": "1.22.13",
  "semver@^6": "6.3.1",
  "tslib@^2": "2.8.1",
  "ws@^8": "8.22.0",
};

export interface Lane {
  id: string;
  /**
   * market and wyw make the report; diag lanes answer one question and run only on `diag`;
   * app lanes build the app scene (app/) and run only on `app`; sweep lanes only on `sweep`.
   */
  group: "market" | "wyw" | "diag" | "app" | "sweep";
  /** The scene the lane builds: the design system alone (`small`, when absent) or the app scene. */
  scene?: "small" | "app";
  /** The lane whose lockfile (locks/<lock>.json) and package name this lane installs with. */
  lock?: string;
  /** Generator options of a variant (a diagnostic, the atomic output of dx-styles). */
  options?: Record<string, boolean | number | string>;
  /** Generator module name under generators/. */
  lib: string;
  layout: Layout;
  /** Human label for the report. */
  label: string;
  deps: Record<string, string>;
  overrides: Record<string, string>;
  /** Range overrides (`name@range`) of the engine's dependency floor, not watched (ENGINE_FLOORS). */
  pins?: Record<string, string>;
  /** Packages whose single installed version the dedupe check asserts. */
  watch: Record<string, string>;
}

const lane = (
  id: string,
  group: Lane["group"],
  lib: string,
  layout: Layout,
  label: string,
  deps: Record<string, string>,
  overrides: Record<string, string> = {},
): Lane => {
  const all = { ...BASE_DEPS, ...deps };
  return {
    id,
    group,
    lib,
    layout,
    label,
    deps: all,
    overrides,
    watch: { ...all, ...overrides },
  };
};

const dxLane = (group: Lane["group"], layout: Layout, dx: string, wyw: string): Lane => {
  const stack = wywStack(wyw);
  const made = lane(
    group === "market" ? "market-dx-styles" : `wyw-${layout}-dx${dx}-wyw${wyw}`,
    group,
    "dx-styles",
    layout,
    group === "market" ? `dx-styles ${dx}` : `dx-styles ${dx}${layout === "single" ? ", one module" : ""} · wyw ${wyw}`,
    { "dx-styles": dx, ...stack.deps },
    stack.overrides,
  );
  return ENGINE_FLOORS[wyw] ? { ...made, pins: ENGINE_FLOORS[wyw] } : made;
};

/**
 * dx-styles × wyw-in-js combinations of the version series (dx-styles 1.3.0 accepts wyw ≥ 2.3.0,
 * 1.5.0 needs ≥ 2.7.1, 1.6.0 and 1.7.0 need ≥ 2.7.2).
 */
export const SERIES: [string, string][] = [
  ["1.3.0", "2.3.0"],
  ["1.3.0", "2.4.4"],
  ["1.3.0", "2.5.1"],
  ["1.3.0", "2.6.0"],
  ["1.3.0", "2.7.1"],
  ["1.4.1", "2.4.4"],
  ["1.4.1", "2.7.1"],
  ["1.5.0", "2.7.1"],
  ["1.5.0", "2.7.2"],
  ["1.6.0", "2.7.2"],
  ["1.7.0", "2.7.2"],
];

/**
 * The dx-styles and the engine of the market lanes of dx-styles and Linaria and of their
 * diagnostic variants: the newest point of the series, what a project installing either library
 * gets. The market lane of dx-styles has a twin with the same packages in the series.
 */
const [DX, ENGINE] = SERIES.at(-1)!;
const linaria = wywStack(ENGINE);
const onEngine = (made: Lane): Lane => (ENGINE_FLOORS[ENGINE] ? { ...made, pins: ENGINE_FLOORS[ENGINE] } : made);

const SMALL_LANES: Lane[] = [
  dxLane("market", "app", DX, ENGINE),
  // The atomic output model of dx-styles (≥ 1.6.0): the same lane with processors.dxStyles.output.
  { ...dxLane("market", "app", DX, ENGINE), id: "market-dx-styles-atomic", label: `dx-styles ${DX}, atomic`, lock: "market-dx-styles", options: { output: "atomic" } },
  onEngine(lane("market-linaria", "market", "linaria", "app", "Linaria 8.3.0", { "@linaria/core": "8.3.0", ...linaria.deps }, linaria.overrides)),
  lane("market-vanilla-extract", "market", "vanilla-extract", "app", "vanilla-extract 1.21.3", {
    "@vanilla-extract/css": "1.21.3",
    "@vanilla-extract/recipes": "0.5.7",
    "@vanilla-extract/vite-plugin": "5.2.6",
  }),
  lane("market-panda", "market", "panda", "app", "Panda 2.4.0", { "@pandacss/dev": "2.4.0", "@pandacss/preset-base": "2.4.0", postcss: "8.5.32" }),
  lane("market-stylex", "market", "stylex", "app", "StyleX 0.19.1", { "@stylexjs/stylex": "0.19.1", "@stylexjs/unplugin": "0.19.1" }),
  lane(
    "market-compiled",
    "market",
    "compiled",
    "app",
    "Compiled 2.0.0",
    { "@compiled/react": "2.0.0", "@compiled/vite-plugin": "2.0.4" },
  ),
  lane("market-emotion", "market", "emotion", "app", "Emotion 11.14", { "@emotion/react": "11.14.0", "@emotion/styled": "11.14.1" }),
  lane("market-styled-components", "market", "styled-components", "app", "styled-components 6.6.0", { "styled-components": "6.6.0" }),
  lane("market-next-yak", "market", "next-yak", "app", "next-yak 9.10.3", { "next-yak": "9.10.3" }),
  lane("market-css-modules", "market", "css-modules", "app", "CSS Modules (no library)", {}),
  ...(["app", "single"] as const).flatMap((layout) => SERIES.map(([dx, wyw]) => dxLane("wyw", layout, dx, wyw))),
  // Linaria with every token written as a static `var(--…)` in the templates instead of
  // interpolated from an evaluated JS object: how much of the Linaria lane is its tokens.
  {
    ...onEngine(lane("diag-linaria-static-vars", "diag", "linaria", "app", "Linaria 8.3.0, static CSS variables", { "@linaria/core": "8.3.0", ...linaria.deps }, linaria.overrides)),
    options: { staticVars: true },
  },
  // Compiled with its opt-in collision-resistant class hash (off by default in 2.0.0).
  {
    ...lane("diag-compiled-collision-resistant", "diag", "compiled", "app", "Compiled 2.0.0, collisionResistantHash", {
      "@compiled/react": "2.0.0",
      "@compiled/vite-plugin": "2.0.4",
    }),
    options: { collisionResistantHash: true },
  },
  // wyw-in-js ≥ 2.6.0 can run transforms in worker threads (`parallel`, experimental):
  // `true` uses min(4, cores − 1) workers.
  { ...dxLane("diag", "app", DX, ENGINE), id: "diag-dx-styles-parallel", label: `dx-styles ${DX}, parallel`, options: { parallel: true } },
  { ...dxLane("diag", "app", DX, ENGINE), id: "diag-dx-styles-parallel-8", label: `dx-styles ${DX}, parallel: 8`, options: { parallel: 8 } },
  { ...dxLane("diag", "single", DX, ENGINE), id: "diag-dx-styles-single-parallel", label: `dx-styles ${DX}, one module, parallel`, options: { parallel: true } },
  {
    ...onEngine(lane("diag-linaria-parallel", "diag", "linaria", "app", "Linaria 8.3.0, parallel", { "@linaria/core": "8.3.0", ...linaria.deps }, linaria.overrides)),
    options: { parallel: true },
  },
  {
    ...onEngine(lane("diag-linaria-static-vars-parallel", "diag", "linaria", "app", "Linaria 8.3.0, static CSS variables, parallel", { "@linaria/core": "8.3.0", ...linaria.deps }, linaria.overrides)),
    options: { staticVars: true, parallel: true },
  },
];

/**
 * The app scene on the packages and lockfiles of the market lanes (`app-<lib>`, `market-` becomes
 * `app-`) and of the per-component series (`app-wyw-dx<dx>-wyw<wyw>`; one styles module has no
 * meaning there).
 */
const APP_LANES: Lane[] = SMALL_LANES.filter((l) => l.group === "market" || (l.group === "wyw" && l.layout === "app")).map((l) => ({
  ...l,
  id: l.group === "market" ? l.id.replace(/^market-/, "app-") : l.id.replace(/^wyw-app-/, "app-wyw-"),
  group: "app",
  scene: "app",
  lock: l.lock ?? l.id,
}));

/**
 * The two dx-styles app lanes with `build.cssMinify: "esbuild"`, for the size sweep only: the
 * dx-styles documentation advises esbuild for atoms inside at-rules, which lightningcss keeps
 * repeated. esbuild is an optional peer dependency of Vite 8 (^0.27.0 || ^0.28.0); 0.28.2 is the
 * newest release the release-age rule allows. One lockfile: the market lane's plus esbuild.
 */
const ESBUILD = "0.28.2";
const SWEEP_LANES: Lane[] = ["app-dx-styles", "app-dx-styles-atomic"].map((id) => {
  const base = APP_LANES.find((l) => l.id === id)!;
  return {
    ...base,
    id: `${id}-esbuild`,
    group: "sweep",
    label: `${base.label}, esbuild CSS minifier`,
    deps: { ...base.deps, esbuild: ESBUILD },
    watch: { ...base.watch, esbuild: ESBUILD },
    lock: "app-dx-styles-esbuild",
    options: { ...base.options, cssMinify: "esbuild" },
  };
});

export const LANES: Lane[] = [...SMALL_LANES, ...APP_LANES, ...SWEEP_LANES];

/** The report lanes a diagnostic run measures next to the diag lanes. */
export const DIAG_COMPARE = ["market-dx-styles", "market-linaria", "market-compiled", `wyw-single-dx${DX}-wyw${ENGINE}`];

export const laneById = (id: string): Lane => {
  const found = LANES.find((l) => l.id === id);
  if (!found) throw new Error(`unknown lane ${id}`);
  return found;
};
