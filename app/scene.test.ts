import assert from "node:assert/strict";
import { test } from "node:test";

import { isToken, type Rule, ruleTokens } from "../scene/ir.ts";
import { TOKENS } from "../scene/tokens.ts";
import { BREAKPOINTS, buildScene, DEFAULT_SCALE, parentOf, parseScale, RESPONSIVE_PROPERTIES, ruleCount, type Scene, TARGETS } from "./scene.ts";

test("same scale, same scene", () => assert.deepEqual(buildScene(DEFAULT_SCALE), buildScene(DEFAULT_SCALE)));

test("the default scale has the fibrous shape", () => {
  const scene = buildScene(DEFAULT_SCALE);
  assert.equal(scene.features.length, 2000);
  assert.equal(scene.features.filter((f) => f.dense).length, 20);
  assert.equal(ruleCount(scene), 6960); // 1980 × 2 + 20 × 150
  for (const f of scene.features) assert.equal(f.rules.length, f.dense ? 150 : 2);
});

const reachable = (scene: Scene): Set<number> => {
  const seen = new Set<number>();
  for (const f of scene.features) {
    for (const leaf of f.leaves) for (let i: number | null = leaf; i !== null && !seen.has(i); i = parentOf(i)) seen.add(i);
  }
  return seen;
};

test("every logic module is reachable from a feature", () => {
  assert.equal(reachable(buildScene(DEFAULT_SCALE)).size, 11000);
  const few = buildScene({ ...DEFAULT_SCALE, features: 10, logic: 4 }); // fewer leaves than features
  assert.equal(reachable(few).size, 4);
  for (const f of few.features) assert.ok(f.leaves.length >= 1);
});

test("groups, leaves and tokens exist", () => {
  const scene = buildScene(DEFAULT_SCALE);
  for (const f of scene.features) {
    assert.equal(f.group, f.index % 30);
    for (const leaf of f.leaves) assert.ok(leaf >= scene.firstLeaf && leaf < 11000);
    for (const rule of f.rules) for (const path of ruleTokens(rule)) {
      const [group, name] = path.split(".");
      assert.ok(name! in (TOKENS as Record<string, object>)[group!]!, path);
    }
  }
});

test("targets are margin-free recipes outside form, list and table tags", () => {
  for (const r of TARGETS) assert.ok(!["input", "select", "textarea", "tr", "li"].includes(r.tag), r.name);
  const scene = buildScene(DEFAULT_SCALE);
  for (const f of scene.features) {
    const recipe = TARGETS.find((r) => r.name === f.target.slot)!;
    assert.ok(f.target.variant in recipe.variants);
    assert.equal(f.target.module, recipe.module);
    assert.deepEqual(Object.keys(f.rules[1]!.decls).sort(), ["marginBlockStart", "marginInlineStart"]);
    assert.equal(f.rules[1]!.states, undefined);
  }
});

test("parseScale", () => {
  assert.deepEqual(parseScale([]), DEFAULT_SCALE);
  assert.deepEqual([DEFAULT_SCALE.fresh, DEFAULT_SCALE.responsive], [0, 0]);
  assert.deepEqual([parseScale(["--fresh=25"]).fresh, parseScale(["--fresh=0"]).fresh, parseScale(["--responsive=100"]).responsive], [25, 0, 100]);
  for (const bad of ["--fresh=101", "--fresh=-1", "--fresh=abc", "--fresh=2.5", "--responsive=", "--responsive=200"]) {
    assert.throws(() => parseScale([bad]), /must be a whole percentage from 0 to 100/, bad);
  }
  assert.deepEqual(parseScale(["--features=250"]), { ...DEFAULT_SCALE, features: 250, logic: 1375 });
  assert.equal(parseScale(["--features=250", "--logic=300"]).logic, 300);
  assert.equal(parseScale(["--rounds=1", "--dense-every=10"]).denseEvery, 10); // other options are ignored here
  for (const bad of ["--rules=1", "--dense-rules=1", "--features=0", "--features=abc", "--depth=0"]) assert.throws(() => parseScale([bad]), /--/);
});

/** Every declaration of a rule with where it sits: the rule itself, a state or a media range. */
const declarations = (rule: Rule): [string, string, unknown][] => [
  ...Object.entries(rule.decls).map(([p, v]): [string, string, unknown] => ["", p, v]),
  ...Object.entries(rule.states ?? {}).flatMap(([state, decls]) => Object.entries(decls!).map(([p, v]): [string, string, unknown] => [state, p, v])),
  ...Object.entries(rule.media ?? {}).flatMap(([query, decls]) => Object.entries(decls).map(([p, v]): [string, string, unknown] => [query, p, v])),
];

const KEYWORD_PROPERTIES = new Set(["display", "textDecorationLine"]);

// A fresh value is one the design system does not have: a feature's own padding, width or colour.
// The structure of the scene (features, targets, which properties each rule declares) stays.
test("fresh: the given share of the free declarations takes a value of its own, the rest of the scene stays", () => {
  const base = buildScene(DEFAULT_SCALE);
  const fresh = buildScene({ ...DEFAULT_SCALE, fresh: 25 });
  assert.deepEqual(fresh, buildScene({ ...DEFAULT_SCALE, fresh: 25 }));
  let free = 0;
  let changed = 0;
  const seen = new Map<string, Set<string>>();
  base.features.forEach((f, i) => {
    const g = fresh.features[i]!;
    assert.deepEqual([g.target, g.leaves, g.dense, g.group], [f.target, f.leaves, f.dense, f.group]);
    f.rules.forEach((rule, k) => {
      const before = declarations(rule);
      const after = declarations(g.rules[k]!);
      assert.deepEqual(after.map(([at, p]) => `${at}|${p}`), before.map(([at, p]) => `${at}|${p}`));
      before.forEach(([, prop, value], j) => {
        if (KEYWORD_PROPERTIES.has(prop)) return assert.deepEqual(after[j]![2], value);
        free++;
        const now = after[j]![2];
        if (JSON.stringify(now) === JSON.stringify(value)) return;
        changed++;
        assert.equal(typeof now, "string", prop);
        assert.ok(!isToken(now as string), prop);
        const values = seen.get(prop) ?? new Set<string>();
        assert.ok(!values.has(now as string), `${prop}: ${now} twice`);
        values.add(now as string);
        seen.set(prop, values);
      });
    });
  });
  assert.ok(Math.abs(changed / free - 0.25) < 0.015, `${changed} of ${free}`);
});

const range = (query: string): [number, number] => {
  const between = query.match(/^\((\d+)rem <= width < (\d+)rem\)$/);
  if (between) return [Number(between[1]), Number(between[2])];
  const from = query.match(/^\(width >= (\d+)rem\)$/);
  if (from) return [Number(from[1]), Infinity];
  throw new Error(`not a range: ${query}`);
};

// The atomic output of dx-styles has no order between two @media of one property that overlap, so
// the responsive variants are written as ranges that do not overlap, as its documentation asks.
test("responsive: the given share of the own rules has variants under two @media ranges that do not overlap", () => {
  assert.ok(buildScene(DEFAULT_SCALE).features.every((f) => f.rules.every((r) => r.media === undefined)));
  const scene = buildScene({ ...DEFAULT_SCALE, responsive: 25 });
  assert.deepEqual(scene, buildScene({ ...DEFAULT_SCALE, responsive: 25 }));
  let own = 0;
  let responsive = 0;
  for (const f of scene.features) {
    assert.equal(f.rules[1]!.media, undefined);
    f.rules.forEach((rule, k) => {
      if (k === 1) return;
      own++;
      if (!rule.media) return;
      responsive++;
      assert.deepEqual(Object.keys(rule.media), BREAKPOINTS);
      const props = Object.values(rule.media).map((decls) => Object.keys(decls));
      assert.equal(props[0]!.length, 1);
      assert.ok(RESPONSIVE_PROPERTIES.includes(props[0]![0]!), props[0]![0]);
      assert.ok(props.every((p) => p.length === 1 && p[0] === props[0]![0]));
    });
  }
  assert.ok(Math.abs(responsive / own - 0.25) < 0.015, `${responsive} of ${own}`);
  const ranges = BREAKPOINTS.map(range);
  for (let i = 0; i < ranges.length; i++) {
    for (let j = i + 1; j < ranges.length; j++) assert.ok(ranges[i]![1] <= ranges[j]![0] || ranges[j]![1] <= ranges[i]![0], `${BREAKPOINTS[i]} and ${BREAKPOINTS[j]} overlap`);
  }
});

// The sweep compares neighbouring sizes and adds one feature at a time, so a larger scene keeps
// every feature of a smaller one (only the logic leaves a feature imports depend on the size).
test("a larger scene keeps the features of a smaller one, fresh values and responsive variants included", () => {
  const at = (features: number) => buildScene({ ...DEFAULT_SCALE, features, logic: 11000, fresh: 25, responsive: 25 });
  const smaller = at(2000);
  const larger = at(2250);
  smaller.features.forEach((f, i) => assert.deepEqual({ ...larger.features[i]!, leaves: f.leaves }, f, `feature ${i}`));
});
