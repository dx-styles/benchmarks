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
};

/** The scale from `--<flag>=<n>` options; other options are left to the caller. */
export const parseScale = (args: string[]): Scale => {
  const scale = { ...DEFAULT_SCALE };
  let logicGiven = false;
  for (const [key, flag] of Object.entries(SCALE_FLAGS) as [keyof Scale, string][]) {
    const arg = args.find((a) => a.startsWith(`--${flag}=`));
    if (arg === undefined) continue;
    const raw = arg.slice(flag.length + 3);
    const value = Number(raw);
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

export const buildScene = (scale: Scale): Scene => {
  const random = mulberry32(1);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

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
    const leaves: number[] = [];
    for (let k = index; k < leafCount; k += scale.features) leaves.push(firstLeaf + k);
    if (leaves.length === 0) leaves.push(firstLeaf + (index % leafCount));
    features.push({ index, group: index % scale.groups, dense, leaves, target, rules });
  }
  return { scale, features, firstLeaf };
};
