import assert from "node:assert/strict";
import { test } from "node:test";

import { ruleTokens } from "../scene/ir.ts";
import { TOKENS } from "../scene/tokens.ts";
import { buildScene, DEFAULT_SCALE, parentOf, parseScale, ruleCount, type Scene, TARGETS } from "./scene.ts";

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
  assert.deepEqual(parseScale(["--features=250"]), { ...DEFAULT_SCALE, features: 250, logic: 1375 });
  assert.equal(parseScale(["--features=250", "--logic=300"]).logic, 300);
  assert.equal(parseScale(["--rounds=1", "--dense-every=10"]).denseEvery, 10); // other options are ignored here
  for (const bad of ["--rules=1", "--dense-rules=1", "--features=0", "--features=abc", "--depth=0"]) assert.throws(() => parseScale([bad]), /--/);
});
