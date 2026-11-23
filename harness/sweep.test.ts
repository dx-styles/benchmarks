import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { generate as generateDx } from "../generators/dx-styles.ts";
import { BREAKPOINTS, buildScene, DEFAULT_SCALE, type Scale, type Scene } from "../app/scene.ts";
import { cssUnits, diffUnits } from "./css-rules.ts";
import { laneById, LANES } from "./lanes.ts";
import { ROOT } from "./util.ts";
import { changeOneValue, parityWidths, renderSweep, runSweep, type SweepDeps, type SweepPlan } from "./sweep.ts";

// A rule is its selector with its body, inside its at-rules: the same rules in another order are
// the same rules, although the file (and its hash) differs.
test("css units: a rule is its selector and body inside its at-rules; order does not count", () => {
  const a = ".a{color:red}.b,.c{gap:1px}@media (min-width:80rem){.a{gap:2px}}@keyframes k{0%{opacity:0}}";
  const b = "@keyframes k{0%{opacity:0}}@media (min-width:80rem){.a{gap:2px}}.b,.c{gap:1px}.a{color:red}";
  assert.deepEqual(cssUnits(a).sort(), cssUnits(b).sort());
  assert.equal(cssUnits(a).length, 4);
  assert.deepEqual(diffUnits(cssUnits(a), cssUnits(b)), { appeared: 0, appearedBytes: 0, disappeared: 0, disappearedBytes: 0 });
  // the same rule outside and inside @media are different rules
  const c = ".a{gap:2px}.b,.c{gap:1px}@media (min-width:80rem){.a{gap:2px}}@keyframes k{0%{opacity:0}}";
  const d = diffUnits(cssUnits(a), cssUnits(c));
  assert.deepEqual([d.appeared, d.disappeared], [1, 1]);
  assert.equal(d.appearedBytes, ".a{gap:2px}".length);
  assert.equal(d.disappearedBytes, ".a{color:red}".length);
  // a repeated rule counts as often as it appears
  assert.deepEqual(diffUnits(cssUnits(".a{x:1}"), cssUnits(".a{x:1}.a{x:1}")), { appeared: 1, appearedBytes: 7, disappeared: 0, disappearedBytes: 0 });
  // strings and comments do not end a block
  assert.deepEqual(cssUnits('/* { */.a{content:"}"}'), ['.a{content:"}"}']);
});

const plan: SweepPlan = {
  features: [250, 500, 750],
  fresh: [0, 10],
  configs: [
    { responsive: 0, minifier: "lightningcss" },
    { responsive: 25, minifier: "esbuild" },
  ],
  parityAt: 750,
  probes: { fresh: [0], at: 750 },
};

/** A fake build: one rule per feature, numbered, plus the lane's model; fails where asked. */
const fakeDeps = (failing: (lane: string, scale: Scale) => boolean): SweepDeps & { builds: string[]; parities: string[] } => {
  const builds: string[] = [];
  const parities: string[] = [];
  return {
    builds,
    parities,
    buildPoint: async (lane, scale, scene) => {
      builds.push(`${lane}@${scale.features}/${scale.fresh}/${scale.responsive}${scene ? "/changed" : ""}`);
      if (failing(lane, scale)) return { ok: false, error: "Error: overlapping @media" };
      const n = scene ? scene.features.length : scale.features;
      const css = Array.from({ length: n }, (_, i) => `.f${i}{gap:${i}px}`).join("") + (scene ? ".changed{x:1}" : "");
      return { ok: true, css, size: { jsRaw: 1, jsGzip: 1, jsBrotli: 1, cssRaw: css.length, cssGzip: 1, cssBrotli: 1, hash: "h" } };
    },
    parity: async (semantic, atomic, widths) => {
      parities.push(`${semantic}|${atomic}|${widths.join(",")}`);
      return widths.map((width) => ({ width, differing: 0, examples: [] }));
    },
    log: () => {},
  };
};

test("sweep: a point whose build fails is recorded with its error, and the sweep goes on", async () => {
  const deps = fakeDeps((lane, scale) => lane === "app-dx-styles-atomic-esbuild" && scale.features === 500 && scale.fresh === 10);
  const result = await runSweep(deps, plan);
  assert.equal(result.points.length, 3 * 2 * 2 * 2); // F × models × fresh levels × configs
  const failed = result.points.filter((p) => p.error);
  assert.equal(failed.length, 1);
  assert.deepEqual([failed[0]!.lane, failed[0]!.features, failed[0]!.fresh, failed[0]!.error], ["app-dx-styles-atomic-esbuild", 500, 10, "Error: overlapping @media"]);
  const after = result.points.find((p) => p.lane === "app-dx-styles-atomic-esbuild" && p.features === 750 && p.fresh === 10)!;
  assert.equal(after.error, undefined);
  assert.equal(after.diff, null, "no diff against a point that did not build");
  const next = result.points.find((p) => p.lane === "app-dx-styles" && p.features === 500 && p.fresh === 0 && p.responsive === 0)!;
  assert.deepEqual(next.diff, { appeared: 250, appearedBytes: next.diff!.appearedBytes, disappeared: 0, disappearedBytes: 0 });
  assert.equal(next.rules, 500);
  assert.equal(result.points.find((p) => p.features === 250)!.diff, null);
  // parity at parityAt for every level but fresh 0 at responsive 0, with the widths of the level
  assert.deepEqual(deps.parities.sort(), [
    "app-dx-styles-esbuild|app-dx-styles-atomic-esbuild|1440,1024,640",
    "app-dx-styles-esbuild|app-dx-styles-atomic-esbuild|1440,1024,640",
    "app-dx-styles|app-dx-styles-atomic|1440",
  ]);
  assert.deepEqual(result.parity.map((p) => [p.fresh, p.responsive, p.minifier]).sort(), [[0, 25, "esbuild"], [10, 0, "lightningcss"], [10, 25, "esbuild"]]);
  // probes at the last F, against that point: one feature added, one value changed
  assert.deepEqual(result.probes.map((p) => [p.lane, p.probe, p.diff?.appeared, p.diff?.disappeared]), [
    ["app-dx-styles", "one feature added", 1, 0],
    ["app-dx-styles-atomic", "one feature added", 1, 0],
    ["app-dx-styles", "one value changed", 1, 0],
    ["app-dx-styles-atomic", "one value changed", 1, 0],
  ]);
  assert.ok(deps.builds.includes("app-dx-styles@751/0/0"));
  assert.match(renderSweep({ group: "sweep", environment: {} as never, ...result }), /overlapping @media/);
});

// The parity of a responsive level is read where each range applies and where neither does: the
// window of the other runs (1,440 px), above 80rem, between 48rem and 80rem, below 48rem.
test("sweep: parity widths put every responsive range in force once, and none once", () => {
  assert.deepEqual(parityWidths(0), [1440]);
  const widths = parityWidths(25);
  assert.deepEqual(widths, [1440, 1024, 640]);
  const rem = 16;
  const inRange = (query: string, px: number): boolean => {
    const between = query.match(/^\((\d+)rem <= width < (\d+)rem\)$/);
    if (between) return Number(between[1]) * rem <= px && px < Number(between[2]) * rem;
    return px >= Number(query.match(/^\(width >= (\d+)rem\)$/)![1]) * rem;
  };
  assert.deepEqual(widths.map((px) => BREAKPOINTS.map((q) => inRange(q, px))), [[false, true], [true, false], [false, false]]);
});

test("sweep: changing one value moves one free declaration of feature 1000 to the next design-system value", () => {
  const scene: Scene = buildScene(DEFAULT_SCALE);
  const changed = changeOneValue(scene);
  assert.notDeepEqual(changed, scene);
  changed.features.forEach((f, i) => i !== 1000 && assert.deepEqual(f, scene.features[i]));
  const [before, after] = [scene.features[1000]!.rules[0]!, changed.features[1000]!.rules[0]!];
  const moved = Object.keys(before.decls).filter((p) => JSON.stringify(before.decls[p]) !== JSON.stringify(after.decls[p]));
  assert.equal(moved.length, 1);
  assert.ok(!["display", "textDecorationLine"].includes(moved[0]!));
  assert.deepEqual(changed.features[1000]!.rules.slice(1), scene.features[1000]!.rules.slice(1));
  assert.deepEqual(buildScene(DEFAULT_SCALE), scene, "the scene given is not changed in place");
});

// The esbuild variants of the two dx-styles lanes: the same lane plus esbuild (an optional peer of
// Vite 8) and `build.cssMinify: "esbuild"`; they run only in the sweep.
test("sweep lanes: esbuild variants differ from the dx-styles lanes only in esbuild and cssMinify", () => {
  assert.deepEqual(LANES.filter((l) => l.group === "sweep").map((l) => l.id), ["app-dx-styles-esbuild", "app-dx-styles-atomic-esbuild"]);
  for (const [variant, base] of [
    ["app-dx-styles-esbuild", "app-dx-styles"],
    ["app-dx-styles-atomic-esbuild", "app-dx-styles-atomic"],
  ] as const) {
    const v = laneById(variant);
    const b = laneById(base);
    assert.deepEqual(v.options, { ...b.options, cssMinify: "esbuild" });
    assert.deepEqual(v.deps, { ...b.deps, esbuild: "0.28.2" });
    assert.deepEqual([v.lib, v.layout, v.scene, v.overrides, v.pins, v.lock], [b.lib, b.layout, b.scene, b.overrides, b.pins, "app-dx-styles-esbuild"]);
  }
  const packages = (id: string): string[] => {
    const lock = JSON.parse(readFileSync(join(ROOT, "locks", `${id}.json`), "utf8")) as { packages: Record<string, { version?: string }> };
    return Object.entries(lock.packages)
      .filter(([path]) => path.includes("node_modules/"))
      .map(([path, entry]) => `${path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length)}@${entry.version}`)
      .sort();
  };
  const added = packages("app-dx-styles-esbuild").filter((p) => !packages("market-dx-styles").includes(p));
  assert.deepEqual(packages("market-dx-styles").filter((p) => !packages("app-dx-styles-esbuild").includes(p)), []);
  assert.ok(added.length > 1 && added.every((p) => /^(esbuild|@esbuild\/[\w-]+)@0\.28\.2$/.test(p)), added.join(", "));
  const plain = generateDx("app", { output: "atomic" });
  const esbuild = generateDx("app", { output: "atomic", cssMinify: "esbuild" });
  assert.deepEqual({ ...esbuild.vite, build: undefined }, { ...plain.vite, build: undefined });
  assert.deepEqual(esbuild.vite.build, ['cssMinify: "esbuild"']);
  assert.equal(plain.vite.build, undefined);
});
