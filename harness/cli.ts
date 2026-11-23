/**
 * node harness/cli.ts <command> [--option=value …]
 *
 *   all       install every lane, then run `market` and `wyw` in one session
 *   market    the library comparison (build, size, first paint, render parity)
 *   wyw       the dx-styles × wyw-in-js version series
 *   diag      the diagnostic lanes next to the report lanes they explain
 *   app       the app scene (app/) in every app lane: build, size, first paint, parity
 *   sweep     the size sweep of the two dx-styles output models (app/README.md)
 *   prepare   write and install lanes without measuring
 *   report    re-render Markdown from a results JSON (--from=results/<file>.json)
 *   summary   rewrite RESULTS.md from the newest results of each group
 *   hashes    rebuild every lane listed in results files (--against=<file,file>) and
 *             check its output hash against the recorded one
 *
 * Options: --rounds=7 --fcp=10 --max-load=8 --max-wait=900 --settle=90
 *          --lanes=<id,id> --no-install (reuse installed lanes)
 * app:     --build-timeout=900 (seconds; a lane whose build runs longer leaves the run)
 *          and the scale: --features=2000 --rules=2 --dense-every=100 --dense-rules=150
 *          --groups=30 --depth=5 --logic=<5.5 × features> --fields=40 --fresh=0 --responsive=0
 *          (percent; --responsive only in the dx-styles lanes of the atomic comparison)
 * Unknown options are rejected.
 */
import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { cpus, totalmem } from "node:os";
import { join } from "node:path";

import { parseScale, type Scale } from "../app/scene.ts";
import { compareRenders, measureBrowser } from "./browser.ts";
import { build, CARDS, measureSize, parallelFallbacks, type SizeMetrics } from "./build.ts";
import { DIAG_COMPARE, type Lane, laneById, LANES } from "./lanes.ts";
import { measureBuilds } from "./measure.ts";
import { checkOptions } from "./options.ts";
import { installLane, type PreparedLane, writeLane } from "./prepare.ts";
import { renderSweep, runSweep, SWEEP_PLAN, sweepDeps, type SweepResult } from "./sweep.ts";
import { type Environment, renderMarket, renderWyw, type RunResult } from "./report.ts";
import { log, ROOT, sleep } from "./util.ts";

const [command = "all", ...rest] = process.argv.slice(2);

checkOptions(command, rest, process.env);
const opt = (name: string, fallback: string): string =>
  rest.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const flag = (name: string): boolean => rest.includes(`--${name}`);

const rounds = Number(opt("rounds", "7"));
const fcpSamples = Number(opt("fcp", "10"));
const maxLoad = Number(opt("max-load", "8"));
const maxWait = Number(opt("max-wait", "900"));
const settle = Number(opt("settle", "90"));
const only = opt("lanes", "").split(",").filter(Boolean);
/** The app scene's scale (app lanes only). */
const scale = parseScale(rest);
/** Build time limit in seconds, off (0) except for `app`. */
const buildTimeout = Number(opt("build-timeout", command === "app" ? "900" : "0"));

const sh = (cmd: string, args: string[]): string => execFileSync(cmd, args, { encoding: "utf8" }).trim();

const benchCommit = (): string => {
  try {
    const head = sh("git", ["-C", ROOT, "rev-parse", "--short", "HEAD"]);
    return `${head}${sh("git", ["-C", ROOT, "status", "--porcelain"]) ? "+dirty" : ""}`;
  } catch {
    return "uncommitted";
  }
};

const COMMIT = benchCommit();

const environment = (chromium?: string): Environment => ({
  date: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
  machine: sh("sysctl", ["-n", "machdep.cpu.brand_string"]),
  cores: cpus().length,
  memoryGb: Math.round(totalmem() / 2 ** 30),
  os: `${sh("sw_vers", ["-productName"])} ${sh("sw_vers", ["-productVersion"])}`,
  node: process.versions.node,
  npm: sh("npm", ["--version"]),
  chromium,
  benchCommit: COMMIT,
  cards: CARDS,
  rounds,
  maxLoad,
  ...(buildTimeout > 0 ? { buildTimeout } : {}),
});

const select = (group?: Lane["group"]): Lane[] =>
  LANES.filter((l) =>
    only.length > 0
      ? only.includes(l.id)
      : group === "diag"
        ? l.group === "diag" || DIAG_COMPARE.includes(l.id)
        : group
          ? l.group === group
          : l.group === "market" || l.group === "wyw",
  );

const prepare = async (lanes: Lane[], install: boolean, appScale: Scale): Promise<PreparedLane[]> => {
  const prepared: PreparedLane[] = [];
  for (const lane of lanes) {
    const p = await writeLane(lane, appScale);
    if (install) await installLane(p, log);
    prepared.push(p);
  }
  if (install && settle > 0) {
    log(`[prepare] settling ${settle}s after the installs`);
    await sleep(settle * 1000);
  }
  return prepared;
};

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

const save = async (run: RunResult): Promise<string> => {
  const dir = join(ROOT, "results");
  await mkdir(dir, { recursive: true });
  const base = join(dir, `${stamp}-${run.group}`);
  await writeFile(`${base}.json`, `${JSON.stringify(run, null, 2)}\n`);
  const md = run.group === "wyw" ? renderWyw(run) : renderMarket(run);
  await writeFile(`${base}.md`, md);
  log(`[results] ${base}.json\n${md}`);
  return md;
};

const sizes = async (prepared: PreparedLane[]): Promise<Record<string, SizeMetrics>> => {
  const out: Record<string, SizeMetrics> = {};
  for (const p of prepared) out[p.lane.id] = await measureSize(p);
  return out;
};

/**
 * Builds, sizes, first paint and parity against `reference`. Only `app` runs have a build
 * time limit; lanes that run out of it get no sizes and no browser samples.
 */
const runMarket = async (prepared: PreparedLane[], group: RunResult["group"] = "market", reference = "market-dx-styles"): Promise<RunResult> => {
  for (const p of prepared.filter((x) => x.lane.options?.parallel !== undefined)) {
    const fallbacks = await parallelFallbacks(p);
    if (fallbacks.length > 0) throw new Error(`${p.lane.id}: wyw-in-js did not use its workers:\n${fallbacks.join("\n")}`);
    log(`[parallel] ${p.lane.id}: no fallback reported, transforms ran in workers`);
  }
  const buildsStart = performance.now();
  const { samples, timedOut } = await measureBuilds(prepared, { rounds, maxLoad, maxWait, timeoutMs: group === "app" ? buildTimeout * 1000 : 0 });
  const buildsMs = performance.now() - buildsStart;
  const live = prepared.filter((p) => !timedOut.includes(p.lane.id));
  const size = await sizes(live);
  const browserStart = performance.now();
  const browser = await measureBrowser(live, fcpSamples);
  const browserMs = performance.now() - browserStart;
  if (!browser.has(reference)) log(`[browser] no render of ${reference}: parity is not compared`);
  const withDiff = compareRenders(browser, reference);
  const chromium = [...browser.values()][0]?.chromium;
  return {
    group,
    environment: environment(chromium),
    lanes: prepared.map((p) => p.lane),
    builds: samples,
    sizes: size,
    browser: withDiff,
    ...(timedOut.length > 0 ? { timedOut } : {}),
    phases: { buildsMs, browserMs },
  };
};

const runWyw = async (prepared: PreparedLane[]): Promise<RunResult> => {
  const { samples } = await measureBuilds(prepared, { rounds, maxLoad, maxWait, timeoutMs: 0 });
  return { group: "wyw", environment: environment(), lanes: prepared.map((p) => p.lane), builds: samples, sizes: await sizes(prepared) };
};

/** RESULTS.md from the newest results file of each group. */
const summary = async (): Promise<void> => {
  const dir = join(ROOT, "results");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  const latest = (group: string): string | undefined => files.filter((f) => f.endsWith(`-${group}.json`)).at(-1);
  const render = async (group: string): Promise<string | null> => {
    const file = latest(group);
    if (!file) return null;
    const run = JSON.parse(await readFile(join(dir, file), "utf8")) as RunResult;
    return `${run.group === "wyw" ? renderWyw(run) : renderMarket(run)}\nRaw data: \`results/${file}\`.\n`;
  };
  const parts = ["# Results", "", "Generated by `npm run bench` (`npm run bench:diag` for the diagnostics). Methodology: README.md.", ""];
  const market = await render("market");
  const wyw = await render("wyw");
  const diag = await render("diag");
  if (market) parts.push("## Libraries on one scene", "", market);
  if (wyw) parts.push("## dx-styles across wyw-in-js versions", "", wyw);
  if (diag) {
    parts.push(
      "## Diagnostics",
      "",
      "Variants that explain report lanes, measured next to them: Linaria with its tokens written as static CSS variables, Compiled with its opt-in `collisionResistantHash`, and wyw-in-js transforms in worker threads (`parallel`, experimental since 2.6.0; `true` means min(4, cores − 1) workers).",
      "",
      diag,
    );
  }
  await writeFile(join(ROOT, "RESULTS.md"), parts.join("\n"));
};

/**
 * Rebuild (cold) every lane the results files list and compare its output hash with the
 * recorded one; reuses the installed node_modules. Returns the number of lanes that differ.
 */
const hashes = async (files: string[]): Promise<number> => {
  if (files.length === 0) throw new Error("hashes needs --against=<results file,…>");
  const expected = new Map<string, string>();
  const differ = new Set<string>();
  for (const file of files) {
    const recorded = JSON.parse(await readFile(file, "utf8")) as RunResult;
    for (const [id, size] of Object.entries(recorded.sizes)) {
      const known = expected.get(id);
      if (known !== undefined && known !== size.hash) {
        log(`${id}: ${file} records ${size.hash}, an earlier file ${known}`);
        differ.add(id);
      }
      expected.set(id, size.hash);
    }
  }
  for (const [id, hash] of expected) {
    const lane = LANES.find((l) => l.id === id);
    if (!lane) {
      log(`${id}: lane gone`);
      differ.add(id);
      continue;
    }
    const p = await writeLane(lane);
    await build(p, true);
    const got = (await measureSize(p)).hash;
    if (got === hash) {
      log(`${id}: ok`);
    } else {
      log(`${id}: ${got} ≠ ${hash}`);
      differ.add(id);
    }
  }
  log(`hashes: ${expected.size} lanes, ${differ.size} differ`);
  return differ.size;
};

switch (command) {
  case "hashes":
    if ((await hashes(opt("against", "").split(",").filter(Boolean))) > 0) process.exitCode = 1;
    break;
  case "prepare":
    await prepare(select(), true, scale);
    break;
  case "market":
    await save(await runMarket(await prepare(select("market"), !flag("no-install"), scale)));
    break;
  case "wyw":
    await save(await runWyw(await prepare(select("wyw"), !flag("no-install"), scale)));
    break;
  case "all": {
    const prepared = await prepare(select(), !flag("no-install"), scale);
    await save(await runMarket(prepared.filter((p) => p.lane.group === "market")));
    await save(await runWyw(prepared.filter((p) => p.lane.group === "wyw")));
    await summary();
    break;
  }
  case "diag":
    await save(await runMarket(await prepare(select("diag"), !flag("no-install"), scale), "diag"));
    await summary();
    break;
  case "app":
    // The results go to results/<time>-app.*; RESULTS.md is left alone.
    await save({ ...(await runMarket(await prepare(select("app"), !flag("no-install"), scale), "app", "app-dx-styles")), scale });
    break;
  case "sweep": {
    // The results go to results/<time>-sweep.*; RESULTS.md is left alone.
    const ids = ["app-dx-styles", "app-dx-styles-atomic", "app-dx-styles-esbuild", "app-dx-styles-atomic-esbuild"];
    if (!flag("no-install")) for (const id of ids) await installLane(await writeLane(laneById(id), scale), log);
    const start = performance.now();
    const result = await runSweep(sweepDeps(log));
    const run: SweepResult = { group: "sweep", environment: environment(), plan: SWEEP_PLAN, ...result, phases: { sweepMs: performance.now() - start } };
    const dir = join(ROOT, "results");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${stamp}-sweep.json`), `${JSON.stringify(run, null, 2)}\n`);
    await writeFile(join(dir, `${stamp}-sweep.md`), renderSweep(run));
    log(`[results] results/${stamp}-sweep.{json,md}`);
    break;
  }
  case "summary":
    await summary();
    break;
  case "report": {
    const run = JSON.parse(await readFile(opt("from", ""), "utf8")) as RunResult;
    log(run.group === "wyw" ? renderWyw(run) : renderMarket(run));
    break;
  }
  default:
    throw new Error(`unknown command ${command}`);
}
