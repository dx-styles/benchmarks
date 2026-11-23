/**
 * The app scene: an application-scale workload around the design system of scene/.
 * Feature components with their own styles, token barrels, and thousands of ordinary
 * (non-style) modules, generated deterministically from a few parameters. Pure data:
 * the generators under app/generators/ turn it into each library's idiom.
 */
import { RECIPES } from "../scene/catalog.ts";
import type { Decls, RecipeSlot, Rule, Value } from "../scene/ir.ts";
import { tok, TOKENS } from "../scene/tokens.ts";

export interface Scale {
  /** Feature components. */
  features: number;
  /** Style rules of an ordinary feature. */
  rules: number;
  /** Every denseEvery-th feature is dense. */
  denseEvery: number;
  /** Style rules of a dense feature. */
  denseRules: number;
  /** Token barrel groups. */
  groups: number;
  /** Re-export chain depth per group. */
  depth: number;
  /** Ordinary (non-style) modules. */
  logic: number;
  /** Runtime fields a feature maps. */
  fields: number;
  /** Percent (0–100) of the free declarations of the features that take a value of their own. */
  fresh: number;
  /** Percent (0–100) of the own rules of the features with variants under two @media ranges. */
  responsive: number;
}

export const DEFAULT_SCALE: Scale = {
  features: 2000,
  rules: 2,
  denseEvery: 100,
  denseRules: 150,
  groups: 30,
  depth: 5,
  logic: 11000,
  fields: 40,
  fresh: 0,
  responsive: 0,
};

export const SCALE_FLAGS: Record<keyof Scale, string> = {
  features: "features",
  rules: "rules",
  denseEvery: "dense-every",
  denseRules: "dense-rules",
  groups: "groups",
  depth: "depth",
  logic: "logic",
  fields: "fields",
  fresh: "fresh",
  responsive: "responsive",
};

/** The parameters given in percent, where 0 is allowed (and the default). */
const PERCENT: ReadonlySet<keyof Scale> = new Set(["fresh", "responsive"]);

/** The scale from `--<flag>=<n>` options; other options are left to the caller. */
export const parseScale = (args: string[]): Scale => {
  const scale = { ...DEFAULT_SCALE };
  let logicGiven = false;
  for (const [key, flag] of Object.entries(SCALE_FLAGS) as [keyof Scale, string][]) {
    const arg = args.find((a) => a.startsWith(`--${flag}=`));
    if (arg === undefined) continue;
    const raw = arg.slice(flag.length + 3);
    const value = Number(raw);
    if (PERCENT.has(key)) {
      if (!/^\d+$/.test(raw) || value > 100) throw new Error(`--${flag} must be a whole percentage from 0 to 100, got "${raw}"`);
      scale[key] = value;
      continue;
    }
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1) {
      throw new Error(`--${flag} must be a positive integer, got "${raw}"`);
    }
    if ((key === "rules" || key === "denseRules") && value < 2) {
      throw new Error(`--${flag} must be at least 2: rule 0 styles the root, rule 1 the design-system element`);
    }
    scale[key] = value;
    if (key === "logic") logicGiven = true;
  }
  if (!logicGiven) scale.logic = Math.round(5.5 * scale.features);
  return scale;
};

/** The design-system element a feature renders and merges its rule 1 onto. */
export interface Target {
  slot: string;
  module: string;
  tag: string;
  variant: string;
}

export interface Feature {
  index: number;
  /** Token barrel group. */
  group: number;
  dense: boolean;
  /** Logic modules the feature imports (leaves of the logic tree). */
  leaves: number[];
  target: Target;
  /** rules[0] styles the root, rules[1] is merged onto the target, rules[2…] style the items. */
  rules: Rule[];
}

export interface Scene {
  scale: Scale;
  features: Feature[];
  /** The first leaf of the logic tree; modules firstLeaf … logic − 1 import nothing below them. */
  firstLeaf: number;
}

/** Logic module i imports its parent: a binary tree rooted at m-0. */
export const parentOf = (i: number): number | null => (i === 0 ? null : Math.floor((i - 1) / 2));

export const ruleCount = (scene: Scene): number => scene.features.reduce((n, f) => n + f.rules.length, 0);

const EXCLUDED_TAGS = new Set(["input", "select", "textarea", "tr", "li"]);

const setsMargin = (rule: Rule): boolean =>
  [rule.decls, ...Object.values(rule.states ?? {})].some((decls) => Object.keys(decls!).some((p) => p.startsWith("margin")));

/** Recipes a feature may render: no form, list or table element, no margin anywhere. */
export const TARGETS: RecipeSlot[] = RECIPES.filter(
  (r) => !EXCLUDED_TAGS.has(r.tag) && ![r.base, ...Object.values(r.variants)].some(setsMargin),
);

const mulberry32 = (seed: number): (() => number) => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const tokens = (group: keyof typeof TOKENS, names?: string[]): Value[] =>
  (names ?? Object.keys(TOKENS[group])).map((name) => tok(`${group}.${name}`));

const SPACE = tokens("space", ["s1", "s2", "s3", "s4", "s5", "s6"]);
const COLOR = tokens("color");

/** The properties an own rule draws from, in the order they are declared. */
const POOL: [string, Value[]][] = [
  ["display", ["block", "flex", "grid"]],
  ["color", COLOR],
  ["backgroundColor", COLOR],
  ["paddingTop", SPACE],
  ["paddingLeft", SPACE],
  ["gap", SPACE],
  ["borderTopLeftRadius", tokens("radius")],
  ["fontSize", tokens("fontSize")],
  ["fontWeight", tokens("fontWeight")],
  ["lineHeight", tokens("leading")],
  ["boxShadow", tokens("shadow")],
  ["opacity", ["0.9", "1"]],
  ["textDecorationLine", ["none", "underline"]],
];

const OWN_PROPERTIES = 4;

/** Properties whose values are keywords: they never take a fresh value. */
const KEYWORD_PROPERTIES = new Set(["display", "textDecorationLine"]);

/**
 * The two ranges of a responsive variant. They do not overlap: the atomic output of dx-styles has
 * no order between two @media of one property that overlap, and its documentation asks a
 * mobile-first cascade of min-width queries to be written as such ranges.
 */
export const BREAKPOINTS = ["(48rem <= width < 80rem)", "(width >= 80rem)"];

/** The properties a responsive variant sets, with the values it draws from. */
const RESPONSIVE: [string, Value[]][] = [
  ["paddingTop", SPACE],
  ["paddingLeft", SPACE],
  ["gap", SPACE],
  ["fontSize", tokens("fontSize")],
];
export const RESPONSIVE_PROPERTIES = RESPONSIVE.map(([prop]) => prop);

/** The design-system values a feature's property draws from (empty for a property it never sets). */
export const designValues = (prop: string): Value[] =>
  [...POOL, ...RESPONSIVE, ["marginBlockStart", SPACE] as [string, Value[]], ["marginInlineStart", SPACE] as [string, Value[]]].find(([p]) => p === prop)?.[1] ?? [];

/** Distinct values per property: n-th fresh value of a property is made from u = 1 + (n · 1237 mod 4000). */
const FRESH_LIMIT = 4000;
const hexColor = (n: number): string => `#${(Math.imul(n + 1, 0x9e3779b1) & 0xffffff).toString(16).padStart(6, "0")}`;
const freshValue = (prop: string, n: number): string => {
  if (n >= FRESH_LIMIT) throw new Error(`more than ${FRESH_LIMIT} fresh values of ${prop}: lower --fresh or --features`);
  const u = 1 + ((n * 1237) % FRESH_LIMIT);
  switch (prop) {
    case "color":
    case "backgroundColor":
      return hexColor(n);
    case "boxShadow":
      return `0 1px 3px ${hexColor(n)}`;
    case "fontSize":
      return `${(1000 + u) / 100}px`;
    case "fontWeight":
      return `${(500 + u) / 5}`;
    case "lineHeight":
      return `${(4000 + u) / 4000}`;
    case "opacity":
      return `${(4000 + u) / 10000}`;
    default:
      // paddings, gap, radius, margins
      return `${u / 100}px`;
  }
};

/**
 * Responsive variants and fresh values come from streams of their own and are drawn feature by
 * feature, so at level 0 the scene is the one without them, and a larger scene keeps every feature
 * of a smaller one.
 */
export const buildScene = (scale: Scale): Scene => {
  const random = mulberry32(1);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const responsiveRandom = mulberry32(2);
  const pickResponsive = <T>(list: readonly T[]): T => list[Math.floor(responsiveRandom() * list.length)]!;
  const freshRandom = mulberry32(3);
  const freshCount = new Map<string, number>();

  /** Rule k ≠ 1 of a feature, with variants for one property under BREAKPOINTS at the responsive level. */
  const withMedia = (rule: Rule): Rule => {
    if (responsiveRandom() >= scale.responsive / 100) return rule;
    const declared = RESPONSIVE.filter(([prop]) => prop in rule.decls);
    const [prop, values] = pickResponsive(declared.length > 0 ? declared : RESPONSIVE);
    return { ...rule, media: Object.fromEntries(BREAKPOINTS.map((query) => [query, { [prop]: pickResponsive(values) }])) };
  };

  /** Every free declaration takes a fresh value at the fresh level. */
  const withFresh = (rule: Rule): Rule => {
    const swap = (decls: Decls): Decls =>
      Object.fromEntries(
        Object.entries(decls).map(([prop, value]) => {
          if (KEYWORD_PROPERTIES.has(prop) || freshRandom() >= scale.fresh / 100) return [prop, value];
          const n = freshCount.get(prop) ?? 0;
          freshCount.set(prop, n + 1);
          return [prop, freshValue(prop, n)];
        }),
      );
    const out: { decls: Decls; states?: Rule["states"]; media?: Rule["media"] } = { decls: swap(rule.decls) };
    if (rule.states) out.states = Object.fromEntries(Object.entries(rule.states).map(([state, decls]) => [state, swap(decls!)]));
    if (rule.media) out.media = Object.fromEntries(Object.entries(rule.media).map(([query, decls]) => [query, swap(decls)]));
    return out;
  };

  const ownRule = (): Rule => {
    const order = POOL.map((_, i) => i);
    for (let i = 0; i < OWN_PROPERTIES; i++) {
      const j = i + Math.floor(random() * (order.length - i));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const decls: Decls = {};
    for (const i of order.slice(0, OWN_PROPERTIES).sort((a, b) => a - b)) {
      const [prop, values] = POOL[i]!;
      decls[prop] = pick(values);
    }
    const states: NonNullable<Rule["states"]> = {};
    if (random() < 1 / 2) states.hover = { backgroundColor: pick(COLOR) };
    if (random() < 1 / 4) states.active = { opacity: "0.85" };
    return Object.keys(states).length > 0 ? { decls, states } : { decls };
  };

  const firstLeaf = Math.floor(scale.logic / 2);
  const leafCount = scale.logic - firstLeaf;
  const features: Feature[] = [];
  for (let index = 0; index < scale.features; index++) {
    const recipe = pick(TARGETS);
    const target: Target = { slot: recipe.name, module: recipe.module, tag: recipe.tag, variant: pick(Object.keys(recipe.variants)) };
    const dense = index % scale.denseEvery === scale.denseEvery - 1;
    const rules: Rule[] = [];
    for (let k = 0; k < (dense ? scale.denseRules : scale.rules); k++) {
      // Rule 1 sets two flow-relative margins. A physical side next to a flow-relative one
      // (marginTop with marginInlineStart) can be the same side in a vertical writing mode, and a
      // compiler that emits one class per declaration then has no order for the two.
      rules.push(k === 1 ? { decls: { marginBlockStart: pick(SPACE), marginInlineStart: pick(SPACE) } } : ownRule());
    }
    if (scale.responsive > 0) rules.forEach((rule, k) => k !== 1 && (rules[k] = withMedia(rule)));
    if (scale.fresh > 0) rules.forEach((rule, k) => (rules[k] = withFresh(rule)));
    const leaves: number[] = [];
    for (let k = index; k < leafCount; k += scale.features) leaves.push(firstLeaf + k);
    if (leaves.length === 0) leaves.push(firstLeaf + (index % leafCount));
    features.push({ index, group: index % scale.groups, dense, leaves, target, rules });
  }
  return { scale, features, firstLeaf };
};
