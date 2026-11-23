/**
 * The size sweep (app/README.md, "Size sweep"): the two dx-styles output models across sizes, fresh
 * values and responsive variants, one cold build per point. Sizes do not depend on the load, so no
 * quiet machine is needed. A point whose build fails is recorded with its error and the sweep goes
 * on; a point is compared rule by rule with the point of the next smaller F of its series.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

import { buildScene, DEFAULT_SCALE, designValues, type Scale, type Scene } from "../app/scene.ts";
import type { Decls, Rule } from "../scene/ir.ts";
import { fingerprintDiff, fingerprintLanes } from "./browser.ts";
import { build } from "./build.ts";
import { cssUnits, diffUnits, type UnitDiff } from "./css-rules.ts";
import { laneById } from "./lanes.ts";
import { type PreparedLane, writeLane } from "./prepare.ts";
import type { Environment } from "./report.ts";

export type Minifier = "lightningcss" | "esbuild";
export const MODELS = ["semantic", "atomic"] as const;
export type Model = (typeof MODELS)[number];

export interface SweepPlan {
  features: number[];
  fresh: number[];
  configs: { responsive: number; minifier: Minifier }[];
  /** The F of the render parity check. */
  parityAt: number;
  /** Probes at F = `at`, responsive 0, lightningcss, at these fresh levels. */
  probes: { fresh: number[]; at: number };
}

/** The points fixed in app/README.md before the first measurement. */
export const SWEEP_PLAN: SweepPlan = {
  features: [250, 500, 750, 1000, 1250, 1500, 1750, 2000],
  fresh: [0, 10, 25, 50],
  configs: [
    { responsive: 0, minifier: "lightningcss" },
    { responsive: 25, minifier: "lightningcss" },
    { responsive: 25, minifier: "esbuild" },
  ],
  parityAt: 1000,
  probes: { fresh: [0, 25], at: 2000 },
};

export const sweepLane = (model: Model, minifier: Minifier): string =>
  `app-dx-styles${model === "atomic" ? "-atomic" : ""}${minifier === "esbuild" ? "-esbuild" : ""}`;

/**
 * Window widths of the parity check: the other runs' 1,440 px (90rem, above both ranges'
 * start), and at a responsive level 1,024 px (64rem, inside 48rem–80rem) and 640 px (40rem,
 * below both).
 */
export const parityWidths = (responsive: number): number[] => (responsive > 0 ? [1440, 1024, 640] : [1440]);

export interface SweepSize {
  jsRaw: number;
  jsGzip: number;
  jsBrotli: number;
  cssRaw: number;
  cssGzip: number;
  cssBrotli: number;
  /** sha256 of the output (asset names normalized), as in the other runs. */
  hash: string;
}

export type PointOutcome = { ok: true; css: string; size: SweepSize } | { ok: false; error: string };

export interface WidthParity {
  width: number;
  differing: number;
  examples: string[];
}

export interface SweepDeps {
  buildPoint: (lane: string, scale: Scale, scene?: Scene) => Promise<PointOutcome>;
  parity: (semantic: string, atomic: string, widths: number[]) => Promise<WidthParity[]>;
  log: (line: string) => void;
}

interface Measured {
  size?: SweepSize;
  /** Style rules in the CSS (atoms in the atomic lane), as units of css-rules.ts. */
  rules?: number;
  cssHash?: string;
  /** Against the point of the next smaller F of the series (a probe: against its base point). */
  diff: UnitDiff | null;
  error?: string;
}

export interface SweepPoint extends Measured {
  lane: string;
  model: Model;
  features: number;
  fresh: number;
  responsive: number;
  minifier: Minifier;
}

export type ProbeName = "one feature added" | "one value changed";

export interface SweepProbe extends Measured {
  lane: string;
  model: Model;
  fresh: number;
  features: number;
  probe: ProbeName;
}

export interface SweepParity {
  fresh: number;
  responsive: number;
  minifier: Minifier;
  features: number;
  widths: WidthParity[];
  error?: string;
}

export interface SweepResult {
  group: "sweep";
  environment: Environment;
  plan?: SweepPlan;
  points: SweepPoint[];
  probes: SweepProbe[];
  parity: SweepParity[];
  phases?: { sweepMs: number };
}

const scaleAt = (features: number, fresh: number, responsive: number, logic = Math.round(5.5 * features)): Scale => ({
  ...DEFAULT_SCALE,
  features,
  logic,
  fresh,
  responsive,
});

const sha = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 12);

const measured = (outcome: PointOutcome, before: string[] | null): { m: Measured; units: string[] | null } => {
  if (!outcome.ok) return { m: { diff: null, error: outcome.error }, units: null };
  const units = cssUnits(outcome.css);
  return { m: { size: outcome.size, rules: units.length, cssHash: sha(outcome.css), diff: before ? diffUnits(before, units) : null }, units };
};

export const runSweep = async (deps: SweepDeps, plan: SweepPlan = SWEEP_PLAN): Promise<Pick<SweepResult, "points" | "probes" | "parity">> => {
  const points: SweepPoint[] = [];
  const probes: SweepProbe[] = [];
  const parity: SweepParity[] = [];
  /** The units of the probes' base points, by `${lane}|${fresh}`. */
  const bases = new Map<string, string[]>();
  for (const fresh of plan.fresh) {
    for (const { responsive, minifier } of plan.configs) {
      const previous = new Map<string, string[] | null>();
      for (const features of plan.features) {
        const built = new Set<Model>();
        for (const model of MODELS) {
          const lane = sweepLane(model, minifier);
          const outcome = await deps.buildPoint(lane, scaleAt(features, fresh, responsive));
          const { m, units } = measured(outcome, previous.get(lane) ?? null);
          previous.set(lane, units);
          if (units) built.add(model);
          if (units && features === plan.probes.at && responsive === 0 && minifier === "lightningcss" && plan.probes.fresh.includes(fresh)) {
            bases.set(`${lane}|${fresh}`, units);
          }
          points.push({ lane, model, features, fresh, responsive, minifier, ...m });
          deps.log(
            `[sweep] ${lane} F=${features} V=${fresh} B=${responsive}: ${m.error ? `build failed: ${m.error.split("\n")[0]}` : `CSS ${m.size!.cssRaw} B, ${m.rules} rules`}`,
          );
        }
        if (features === plan.parityAt && !(fresh === 0 && responsive === 0)) {
          const entry: SweepParity = { fresh, responsive, minifier, features, widths: [] };
          if (built.size === MODELS.length) {
            try {
              entry.widths = await deps.parity(sweepLane("semantic", minifier), sweepLane("atomic", minifier), parityWidths(responsive));
            } catch (error) {
              entry.error = String((error as Error).message ?? error);
            }
          } else entry.error = "a build of this point failed";
          parity.push(entry);
        }
      }
    }
  }
  const at = plan.probes.at;
  for (const fresh of plan.probes.fresh) {
    const runs: [ProbeName, Scale, Scene | undefined][] = [
      ["one feature added", scaleAt(at + 1, fresh, 0, Math.round(5.5 * at)), undefined],
      ["one value changed", scaleAt(at, fresh, 0), changeOneValue(buildScene(scaleAt(at, fresh, 0)))],
    ];
    for (const [probe, scale, scene] of runs) {
      for (const model of MODELS) {
        const lane = sweepLane(model, "lightningcss");
        const { m } = measured(await deps.buildPoint(lane, scale, scene), bases.get(`${lane}|${fresh}`) ?? null);
        probes.push({ lane, model, fresh, features: scale.features, probe, ...m });
        deps.log(`[sweep] probe ${probe} ${lane} V=${fresh}: ${m.diff ? `${m.diff.appeared} rules appeared, ${m.diff.disappeared} disappeared` : (m.error ?? "no base")}`);
      }
    }
  }
  return { points, probes, parity };
};

const KEYWORDS = new Set(["display", "textDecorationLine"]);

/**
 * The scene with one value changed: in feature 1,000 (or the middle feature of a smaller scene),
 * the first free declaration of rule 0 takes the next value of its design-system list (the first,
 * if its value is a fresh one). The scene given is not changed.
 */
export const changeOneValue = (scene: Scene): Scene => {
  const index = Math.min(1000, Math.floor(scene.features.length / 2));
  const feature = scene.features[index]!;
  const rule = feature.rules[0]!;
  const prop = Object.keys(rule.decls).find((p) => !KEYWORDS.has(p));
  if (!prop) throw new Error(`feature ${index}: rule 0 has no free declaration`);
  const values = designValues(prop);
  const now = values.findIndex((v) => JSON.stringify(v) === JSON.stringify(rule.decls[prop]));
  const decls: Decls = { ...rule.decls, [prop]: values[(now + 1) % values.length]! };
  const rules: Rule[] = [{ ...rule, decls }, ...feature.rules.slice(1)];
  const features = [...scene.features];
  features[index] = { ...feature, rules };
  return { ...scene, features };
};

/** The real builds: write the lane at the scale (or scene), build it cold, read its output. */
export const sweepDeps = (log: (line: string) => void): SweepDeps => {
  const prepared = new Map<string, PreparedLane>();
  return {
    log,
    buildPoint: async (id, scale, scene) => {
      const p = await writeLane(laneById(id), scale, scene);
      prepared.set(id, p);
      try {
        await build(p, true);
      } catch (error) {
        return { ok: false, error: String((error as Error).message ?? error).slice(0, 4000) };
      }
      const assets = join(p.dir, "dist", "assets");
      const size: SweepSize = { jsRaw: 0, jsGzip: 0, jsBrotli: 0, cssRaw: 0, cssGzip: 0, cssBrotli: 0, hash: "" };
      const hash = createHash("sha256");
      let css = "";
      for (const file of (await readdir(assets)).sort()) {
        const bytes = await readFile(join(assets, file));
        hash.update(file.replace(/-[\w-]{8}(\.\w+)$/, "$1"));
        hash.update(bytes);
        const kind = file.endsWith(".js") ? "js" : file.endsWith(".css") ? "css" : null;
        if (!kind) continue;
        size[`${kind}Raw`] += bytes.length;
        size[`${kind}Gzip`] += gzipSync(bytes, { level: 9 }).length;
        size[`${kind}Brotli`] += brotliCompressSync(bytes).length;
        if (kind === "css") css += bytes.toString("utf8");
      }
      size.hash = hash.digest("hex").slice(0, 12);
      return { ok: true, css, size };
    },
    parity: async (semantic, atomic, widths) => {
      const out: WidthParity[] = [];
      for (const width of widths) {
        const [a, b] = await fingerprintLanes([prepared.get(semantic)!, prepared.get(atomic)!], width);
        out.push({ width, ...fingerprintDiff(a!, b!) });
      }
      return out;
    },
  };
};

const kb = (bytes: number): string => (bytes / 1024).toFixed(1);
const trio = (raw: number, gz: number, br: number): string => `${kb(raw)} / ${kb(gz)} / ${kb(br)}`;
const change = (d: UnitDiff | null): string =>
  d ? `+${d.appeared} / −${d.disappeared} (+${kb(d.appearedBytes)} / −${kb(d.disappearedBytes)} KB)` : "—";
const firstLine = (error: string): string => error.split("\n").find((l) => l.trim())!.trim().replace(/\|/g, "\\|").slice(0, 200);

export const renderSweep = (run: SweepResult): string => {
  const env = run.environment;
  const lines = [
    "# Size sweep of the dx-styles output models",
    "",
    `_${env.date ?? ""} · ${env.machine ?? ""} · Node ${env.node ?? ""}${env.chromium ? ` · Chromium ${env.chromium}` : ""} · bench ${env.benchCommit ?? ""}_`,
    "",
    "_App scene at the default scale but F, V (fresh values, %) and B (responsive rules, %); one cold build per point (app/README.md, \"Size sweep\"). Sizes in KB raw / gzip / brotli. Rules: style rules in the CSS (atoms in the atomic lane). Change: rules (a selector with its body, inside its at-rules) that appeared / disappeared against the point of the next smaller F, and their size._",
    "",
  ];
  const series = [...new Set(run.points.map((p) => `${p.fresh}|${p.responsive}|${p.minifier}`))];
  for (const key of series) {
    const [fresh, responsive, minifier] = key.split("|");
    lines.push(`## V = ${fresh} %, B = ${responsive} %, ${minifier}`, "");
    lines.push("| F | Model | CSS | JS | Total | Rules | CSS hash | Change |", "| --: | --- | --: | --: | --: | --: | --- | --- |");
    for (const p of run.points.filter((x) => `${x.fresh}|${x.responsive}|${x.minifier}` === key)) {
      if (p.error) {
        lines.push(`| ${p.features} | ${p.model} | build failed: ${firstLine(p.error)} | | | | | |`);
        continue;
      }
      const z = p.size!;
      lines.push(
        `| ${p.features} | ${p.model} | ${trio(z.cssRaw, z.cssGzip, z.cssBrotli)} | ${trio(z.jsRaw, z.jsGzip, z.jsBrotli)} | ${trio(z.cssRaw + z.jsRaw, z.cssGzip + z.jsGzip, z.cssBrotli + z.jsBrotli)} | ${p.rules} | ${p.cssHash} | ${change(p.diff)} |`,
      );
    }
    lines.push("");
  }
  if (run.probes.length > 0) {
    lines.push("## Probes", "", "Against the point of the same model and V at the largest F, B = 0, lightningcss.", "");
    lines.push("| V | Model | Probe | Rules | CSS hash | Change |", "| --: | --- | --- | --: | --- | --- |");
    for (const p of run.probes) {
      lines.push(`| ${p.fresh} | ${p.model} | ${p.probe} | ${p.error ? `build failed: ${firstLine(p.error)}` : p.rules} | ${p.cssHash ?? "—"} | ${change(p.diff)} |`);
    }
    lines.push("");
  }
  if (run.parity.length > 0) {
    lines.push("## Render parity of the atomic lane against the semantic one", "");
    lines.push("| V | B | Minifier | F | Window width, px | Elements that differ |", "| --: | --: | --- | --: | --: | --- |");
    for (const p of run.parity) {
      if (p.error) lines.push(`| ${p.fresh} | ${p.responsive} | ${p.minifier} | ${p.features} | — | not compared: ${firstLine(p.error)} |`);
      for (const w of p.widths) {
        lines.push(`| ${p.fresh} | ${p.responsive} | ${p.minifier} | ${p.features} | ${w.width} | ${w.differing === 0 ? "none" : `${w.differing} (${w.examples[0]?.replace(/\|/g, "\\|").slice(0, 160)})`} |`);
      }
    }
    lines.push("");
  }
  return lines.join("\n");
};
