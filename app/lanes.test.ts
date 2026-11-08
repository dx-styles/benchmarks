import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { laneById, LANES } from "../harness/lanes.ts";
import { ROOT } from "../harness/util.ts";

test("18 app lanes, each on an existing lockfile with its lock lane's packages", () => {
  const app = LANES.filter((l) => l.group === "app");
  assert.equal(app.length, 18);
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
