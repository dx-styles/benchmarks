import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { generate as generateDx } from "../generators/dx-styles.ts";
import { generate } from "../generators/panda.ts";
import { generate as generateAppDx } from "../app/generators/dx-styles.ts";
import { buildScene, DEFAULT_SCALE } from "../app/scene.ts";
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
    "market-dx-styles-atomic",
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
  const series = packages(`wyw-app-dx${SERIES.at(-1)![0]}-wyw${engine}`);
  for (const id of ["market-dx-styles", "market-dx-styles-atomic", "diag-dx-styles-parallel", "diag-dx-styles-parallel-8", "diag-dx-styles-single-parallel"]) {
    const lane = laneById(id);
    assert.deepEqual([...packages(lane.lock ?? lane.id)].sort(), [...series].sort(), id);
  }
  const linaria = packages("market-linaria");
  assert.deepEqual([...linaria].filter((p) => !series.has(p)), ["@linaria/core@8.3.0"]);
  assert.deepEqual([...series].filter((p) => !linaria.has(p)).sort(), ["csstype@3.2.3", "dx-styles@1.7.0"]);
  for (const id of ["diag-linaria-parallel", "diag-linaria-static-vars", "diag-linaria-static-vars-parallel"]) {
    assert.deepEqual([...packages(id)].sort(), [...linaria].sort(), id);
  }
});

// dx-styles 1.7.0 (2026-12-01) has the dependencies of 1.6.0 and changes its runtime (class names
// of cx and recipes are parsed once). The market, app and diagnostic lanes of dx-styles move to
// it, and the series gains 1.7.0 on 2.7.2 so that the market lane keeps a twin with the same
// packages in the series; the older points of the series, 1.6.0 among them, stay as they were.
test("dx-styles 1.7.0: the main and diagnostic lanes run it on wyw 2.7.2, the series keeps its points and gains it", () => {
  assert.deepEqual(SERIES, [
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
  ]);
  const ids = [
    "market-dx-styles",
    "market-dx-styles-atomic",
    "app-dx-styles",
    "app-dx-styles-atomic",
    "diag-dx-styles-parallel",
    "diag-dx-styles-parallel-8",
    "diag-dx-styles-single-parallel",
    "wyw-app-dx1.7.0-wyw2.7.2",
    "wyw-single-dx1.7.0-wyw2.7.2",
    "app-wyw-dx1.7.0-wyw2.7.2",
  ];
  for (const id of ids) {
    const lane = laneById(id);
    assert.equal(lane.deps["dx-styles"], "1.7.0", id);
    assert.equal(lane.overrides["@wyw-in-js/transform"], "2.7.2", id);
    const lock = JSON.parse(readFileSync(join(ROOT, "locks", `${lane.lock ?? lane.id}.json`), "utf8")) as { packages: Record<string, { version?: string }> };
    assert.equal(lock.packages["node_modules/dx-styles"]?.version, "1.7.0", id);
  }
  assert.equal(laneById("wyw-app-dx1.5.0-wyw2.7.2").deps["dx-styles"], "1.5.0");
  for (const id of ["wyw-app-dx1.6.0-wyw2.7.2", "wyw-single-dx1.6.0-wyw2.7.2", "app-wyw-dx1.6.0-wyw2.7.2"]) {
    const lane = laneById(id);
    const lock = JSON.parse(readFileSync(join(ROOT, "locks", `${lane.lock ?? lane.id}.json`), "utf8")) as { packages: Record<string, { version?: string }> };
    assert.deepEqual([lane.deps["dx-styles"], lock.packages["node_modules/dx-styles"]?.version], ["1.6.0", "1.6.0"], id);
  }
});

// The atomic model is one option of the same build (processors.dxStyles.output); everything else,
// packages included, is the semantic lane's.
test("atomic: the atomic lanes differ from the semantic ones only in output: atomic", () => {
  for (const [atomic, semantic] of [
    ["market-dx-styles-atomic", "market-dx-styles"],
    ["app-dx-styles-atomic", "app-dx-styles"],
  ] as const) {
    const a = laneById(atomic);
    const s = laneById(semantic);
    assert.deepEqual(a.options, { output: "atomic" }, atomic);
    assert.equal(s.options, undefined, semantic);
    assert.equal(a.lock ?? a.id, "market-dx-styles", atomic);
    assert.equal(s.lock ?? s.id, "market-dx-styles", semantic);
    assert.deepEqual([a.group, a.scene, a.lib, a.layout, a.deps, a.overrides, a.pins, a.watch], [s.group, s.scene, s.lib, s.layout, s.deps, s.overrides, s.pins, s.watch], atomic);
  }
  const semantic = generateDx("app", {});
  const atomic = generateDx("app", { output: "atomic" });
  assert.deepEqual(atomic.files, semantic.files);
  assert.deepEqual(semantic.vite.plugins, ["wyw({ displayName: false, prefixer: false, processors: { dxStyles: { minifyClassNames: true } } })"]);
  assert.deepEqual(atomic.vite.plugins, ['wyw({ displayName: false, prefixer: false, processors: { dxStyles: { minifyClassNames: true, output: "atomic" } } })']);
  const scene = buildScene({ ...DEFAULT_SCALE, features: 6, denseEvery: 3, denseRules: 5, groups: 2, depth: 2, logic: 33, fields: 3 });
  const app = generateAppDx(scene, {});
  const appAtomic = generateAppDx(scene, { output: "atomic" });
  assert.deepEqual(appAtomic.files, app.files);
  assert.deepEqual(appAtomic.vite, atomic.vite);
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
