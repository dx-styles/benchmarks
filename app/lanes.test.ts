import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { laneById, LANES } from "../harness/lanes.ts";
import { ROOT } from "../harness/util.ts";
import { generate as generatePanda } from "./generators/panda.ts";
import { buildScene, DEFAULT_SCALE } from "./scene.ts";

test("19 app lanes, each on an existing lockfile with its lock lane's packages", () => {
  const app = LANES.filter((l) => l.group === "app");
  assert.equal(app.length, 19);
  assert.ok(app.some((l) => l.id === "app-wyw-dx1.5.0-wyw2.7.2"));
  for (const lane of app) {
    assert.equal(lane.scene, "app");
    const lock = laneById(lane.lock!);
    assert.notEqual(lock.group, "app");
    assert.deepEqual([lane.lib, lane.layout, lane.deps, lane.overrides, lane.watch, lane.options], [lock.lib, lock.layout, lock.deps, lock.overrides, lock.watch, lock.options]);
    assert.ok(existsSync(join(ROOT, "locks", `${lane.lock}.json`)), lane.lock);
  }
  assert.ok(app.some((l) => l.id === "app-dx-styles") && app.some((l) => l.id === "app-wyw-dx1.4.1-wyw2.4.4"));
  assert.equal(new Set(LANES.map((l) => l.id)).size, LANES.length);
});

test("current lanes keep the small scene", () => {
  for (const lane of LANES.filter((l) => l.group !== "app")) assert.deepEqual([lane.scene, lane.lock], [undefined, undefined], lane.id);
});

// The app lane takes its Panda config from the design system and its packages from the market
// lane. Without the preset that defines Panda's conditions every `_hover`, `_active`,
// `_focusVisible` and `_disabled` block is dropped without a warning (harness/lanes.test.ts).
test("panda: the app lane's config loads the preset that defines its conditions, and the lane installs it", () => {
  const scene = buildScene({ ...DEFAULT_SCALE, features: 6, denseEvery: 3, denseRules: 5, groups: 2, depth: 2, logic: 33, fields: 3 });
  const { files } = generatePanda(scene, {});
  const features = Object.entries(files).filter(([path]) => path.startsWith("src/features/"));
  assert.ok(features.some(([, text]) => /\b_(hover|active|focusVisible|disabled): \{/.test(text)), "the features use conditions");
  const presets = JSON.parse(files["panda.config.ts"]!.match(/^  presets: (\[.*\]),$/m)?.[1] ?? "[]") as string[];
  assert.deepEqual(presets, ["@pandacss/preset-base"]);
  const { deps } = laneById("app-panda");
  for (const preset of presets) assert.equal(deps[preset], deps["@pandacss/dev"], `app-panda installs ${preset} of its Panda version`);
});
