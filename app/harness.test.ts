import assert from "node:assert/strict";
import { test } from "node:test";

import { compareRenders } from "../harness/browser.ts";
import { laneById } from "../harness/lanes.ts";
import { checkOptions } from "../harness/options.ts";
import { renderMarket, type RunResult } from "../harness/report.ts";

const render = (fingerprint: string[]) => ({ samples: [{ fcp: 10, lcp: 10, load: 1 }], fingerprint, chromium: "1" });

test("parity without the reference render says so instead of counting every element", () => {
  const without = compareRenders(new Map([["app-linaria", render(["A", "B"])]]), "app-dx-styles");
  assert.equal(without["app-linaria"]!.noReference, true);
  const withRef = compareRenders(new Map([["app-dx-styles", render(["A", "B"])], ["app-linaria", render(["A", "C"])]]), "app-dx-styles");
  assert.equal(withRef["app-linaria"]!.differing, 1);
  assert.equal(withRef["app-linaria"]!.noReference, undefined);

  const lane = laneById("app-linaria");
  const run: RunResult = {
    group: "app",
    environment: { date: "d", machine: "m", cores: 1, memoryGb: 1, os: "o", node: "n", npm: "n", benchCommit: "c", cards: 120, rounds: 1, maxLoad: 8 },
    lanes: [lane],
    builds: [{ lane: lane.id, round: 0, cold: 1000, warm: 900, load: 1, hash: "h" }],
    sizes: { [lane.id]: { jsRaw: 1, jsGzip: 1, cssRaw: 1, cssGzip: 1, hash: "h" } },
    browser: without,
  };
  assert.match(renderMarket(run), /\| — \(no reference render\) \|/);
});

test("options that would make a run silently differ from the request stop it", () => {
  assert.throws(() => checkOptions("app", ["--feature=20"], {}), /unknown option --feature/);
  assert.throws(() => checkOptions("app", ["250"], {}), /unknown option 250/);
  for (const bad of ["--build-timeout=15m", "--build-timeout=-1", "--build-timeout="]) {
    assert.throws(() => checkOptions("app", [bad], {}), /--build-timeout must be/, bad);
  }
  assert.throws(() => checkOptions("market", ["--build-timeout=5"], {}), /--build-timeout applies only to app/);
  assert.throws(() => checkOptions("app", ["--lanes=app-dx-stlyes"], {}), /unknown lane app-dx-stlyes/);
  assert.throws(() => checkOptions("app", ["--lanes=market-linaria"], {}), /market-linaria is not an app lane/);
  assert.throws(() => checkOptions("market", ["--lanes=app-linaria"], {}), /app-linaria is an app lane/);
  // `npm run bench:app --features=250` (no `--`): npm keeps the flag as npm_config_features
  assert.throws(() => checkOptions("app", [], { npm_config_features: "250" }), /npm run bench:app -- --features=250/);
  assert.throws(() => checkOptions("app", [], { npm_config_install: "" }), /npm run bench:app -- --no-install/);
  // accepted
  checkOptions("app", ["--features=250", "--lanes=app-dx-styles,app-linaria", "--build-timeout=0.001", "--no-install"], { npm_config_features: "250" });
  checkOptions("prepare", ["--lanes=app-linaria,market-linaria"], {});
  checkOptions("hashes", ["--against=results/a.json"], {});
  checkOptions("sweep", ["--no-install"], {});
  assert.throws(() => checkOptions("sweep", ["--features=250"], {}), /--features=250 does not apply to sweep/);
});
