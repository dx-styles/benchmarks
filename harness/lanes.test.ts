import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { generate } from "../generators/panda.ts";
import { ENGINE_FLOORS, LANES, laneById, SERIES } from "./lanes.ts";
import { ROOT } from "./util.ts";

// wyw-in-js 2.7.2 needs minimatch ^11.0.5, and no release of that range is as old as the
// release-age rule asks; such packages are held at the oldest release the range accepts.
test("wyw 2.7.2: the lanes hold the engine's young dependencies at the oldest release its ranges accept", () => {
  const floors = { "minimatch@^11": "11.0.5", "@isaacs/nonrecursive-glob-match@^1": "1.1.0", "brace-expansion@^5": "5.0.12" };
  for (const id of ["wyw-app-dx1.5.0-wyw2.7.2", "wyw-single-dx1.5.0-wyw2.7.2", "app-wyw-dx1.5.0-wyw2.7.2"]) {
    const lane = laneById(id);
    assert.deepEqual(lane.pins, floors, id);
    assert.equal(lane.overrides["@wyw-in-js/transform"], "2.7.2", id);
    assert.ok(!Object.keys(lane.watch).some((name) => name in floors), `${id}: a pin is not a watched package name`);
  }
  for (const id of ["wyw-app-dx1.5.0-wyw2.7.2", "wyw-single-dx1.5.0-wyw2.7.2"]) {
    const lock = JSON.parse(readFileSync(join(ROOT, "locks", `${id}.json`), "utf8")) as { packages: Record<string, { version?: string }> };
    const installed = (name: string): string[] =>
      [...new Set(Object.entries(lock.packages).filter(([path]) => path.endsWith(`node_modules/${name}`)).map(([, entry]) => entry.version!))].sort();
    assert.deepEqual(installed("@wyw-in-js/transform"), ["2.7.2"], id);
    assert.ok(installed("minimatch").includes("11.0.5") && !installed("minimatch").some((v) => v.startsWith("11.") && v !== "11.0.5"), `${id}: minimatch ${installed("minimatch")}`);
    assert.deepEqual(installed("@isaacs/nonrecursive-glob-match"), ["1.1.0"], id);
    assert.ok(!installed("brace-expansion").some((v) => v.startsWith("5.") && v !== "5.0.12"), `${id}: brace-expansion ${installed("brace-expansion")}`);
  }
  assert.equal(laneById("app-wyw-dx1.5.0-wyw2.7.1").pins, undefined);
});

// A fresh install would take the newest third-party releases (rolldown, …), so 2.7.1 against
// 2.7.2 would also compare bundlers. The 2.7.2 lockfiles are the 2.7.1 ones updated in place.
test("wyw 2.7.2: the lockfiles differ from the 2.7.1 ones only in the engine and its floor", () => {
  const engine = (name: string): boolean =>
    name.startsWith("@wyw-in-js/") || ["minimatch", "brace-expansion", "@isaacs/nonrecursive-glob-match", "balanced-match"].includes(name);
  const packages = (id: string): Set<string> => {
    const lock = JSON.parse(readFileSync(join(ROOT, "locks", `${id}.json`), "utf8")) as { packages: Record<string, { version?: string }> };
    return new Set(
      Object.entries(lock.packages)
        .filter(([path]) => path.includes("node_modules/"))
        .map(([path, entry]) => `${path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length)}@${entry.version}`),
    );
  };
  for (const layout of ["app", "single"]) {
    const before = packages(`wyw-${layout}-dx1.5.0-wyw2.7.1`);
    const after = packages(`wyw-${layout}-dx1.5.0-wyw2.7.2`);
    const changed = [...before].filter((p) => !after.has(p)).concat([...after].filter((p) => !before.has(p)));
    assert.deepEqual(changed.filter((p) => !engine(p.slice(0, p.lastIndexOf("@")))), [], layout);
  }
});

// The market lanes of dx-styles and Linaria and their diagnostic variants run on one engine,
// the newest wyw-in-js of the series, and install what the series lane of that engine installs.
test("engine: the market and diagnostic lanes of dx-styles and Linaria run on the newest wyw-in-js of the series", () => {
  const engine = SERIES.at(-1)![1];
  assert.equal(engine, "2.7.2");
  const onEngine = LANES.filter((l) => (l.group === "market" || l.group === "diag") && (l.lib === "dx-styles" || l.lib === "linaria"));
  assert.deepEqual(onEngine.map((l) => l.id).sort(), [
    "diag-dx-styles-parallel",
    "diag-dx-styles-parallel-8",
    "diag-dx-styles-single-parallel",
    "diag-linaria-parallel",
    "diag-linaria-static-vars",
    "diag-linaria-static-vars-parallel",
    "market-dx-styles",
    "market-linaria",
  ]);
  for (const lane of onEngine) {
    for (const pkg of ["transform", "processor-utils", "shared", "vite"]) assert.equal(lane.overrides[`@wyw-in-js/${pkg}`], engine, `${lane.id} @wyw-in-js/${pkg}`);
    assert.deepEqual(lane.pins, ENGINE_FLOORS[engine], lane.id);
  }
  const packages = (id: string): Set<string> => {
    const lock = JSON.parse(readFileSync(join(ROOT, "locks", `${id}.json`), "utf8")) as { packages: Record<string, { version?: string }> };
    return new Set(
      Object.entries(lock.packages)
        .filter(([path]) => path.includes("node_modules/"))
        .map(([path, entry]) => `${path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length)}@${entry.version}`),
    );
  };
  const series = packages(`wyw-app-dx1.5.0-wyw${engine}`);
  for (const id of ["market-dx-styles", "diag-dx-styles-parallel", "diag-dx-styles-parallel-8", "diag-dx-styles-single-parallel"]) {
    assert.deepEqual([...packages(id)].sort(), [...series].sort(), id);
  }
  const linaria = packages("market-linaria");
  assert.deepEqual([...linaria].filter((p) => !series.has(p)), ["@linaria/core@8.3.0"]);
  assert.deepEqual([...series].filter((p) => !linaria.has(p)).sort(), ["csstype@3.2.3", "dx-styles@1.5.0"]);
  for (const id of ["diag-linaria-parallel", "diag-linaria-static-vars", "diag-linaria-static-vars-parallel"]) {
    assert.deepEqual([...packages(id)].sort(), [...linaria].sort(), id);
  }
});

// Without a preset Panda 2.4.0 defines no conditions: every `_hover`, `_active`, `_focusVisible`
// and `_disabled` block of the lane's styles is dropped without a warning.
test("panda: the config loads the preset that defines its conditions, and the lane installs it", () => {
  const { files } = generate();
  assert.ok(Object.values(files).some((text) => /\b_(hover|active|focusVisible|disabled): \{/.test(text)), "the styles use conditions");
  const presets = JSON.parse(files["panda.config.ts"]!.match(/^  presets: (\[.*\]),$/m)?.[1] ?? "[]") as string[];
  assert.deepEqual(presets, ["@pandacss/preset-base"]);
  const { deps } = laneById("market-panda");
  for (const preset of presets) assert.equal(deps[preset], deps["@pandacss/dev"], `market-panda installs ${preset} of its Panda version`);
});
