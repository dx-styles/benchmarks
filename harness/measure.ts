/**
 * Build measurement: one unrecorded warm-up build per lane (it fills the OS file cache
 * after the install), then rounds. Every round builds every lane cold and then warm,
 * in forward order on even rounds and backward on odd ones, so no lane is always first
 * or last. Before each round the harness waits for the 1-minute load average to drop
 * under the limit, and records the load next to every sample. A lane whose build runs
 * longer than the time limit (if one is set) loses its samples and leaves the run.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { build } from "./build.ts";
import type { PreparedLane } from "./prepare.ts";
import { load1, log, sleep, TimeoutError } from "./util.ts";

export interface BuildSample {
  lane: string;
  round: number;
  cold: number;
  warm: number;
  load: number;
  hash: string;
}

export const hashDist = async (p: PreparedLane): Promise<string> => {
  const assets = join(p.dir, "dist", "assets");
  const hash = createHash("sha256");
  for (const file of (await readdir(assets)).sort()) {
    hash.update(file.replace(/-[\w-]{8}(\.\w+)$/, "$1"));
    hash.update(await readFile(join(assets, file)));
  }
  return hash.digest("hex").slice(0, 12);
};

export const waitForQuiet = async (maxLoad: number, maxWaitS: number): Promise<number> => {
  const start = Date.now();
  while (load1() > maxLoad && Date.now() - start < maxWaitS * 1000) await sleep(15_000);
  return Math.round((Date.now() - start) / 1000);
};

export const measureBuilds = async (
  lanes: PreparedLane[],
  opts: { rounds: number; maxLoad: number; maxWait: number; timeoutMs: number },
): Promise<{ samples: BuildSample[]; timedOut: string[] }> => {
  const timedOut: string[] = [];
  /** One build, or null when it ran out of time (the lane then leaves the run). */
  const timed = async (p: PreparedLane, cold: boolean): Promise<number | null> => {
    try {
      return await build(p, cold, opts.timeoutMs);
    } catch (error) {
      if (!(error instanceof TimeoutError)) throw error;
      timedOut.push(p.lane.id);
      log(`[builds] ${p.lane.id}: a ${cold ? "cold" : "warm"} build ran longer than ${opts.timeoutMs / 1000} s; the lane leaves the run`);
      return null;
    }
  };
  const live = (): PreparedLane[] => lanes.filter((p) => !timedOut.includes(p.lane.id));
  for (const p of lanes) await timed(p, true);
  log(`[builds] warm-up done (${live().length} lanes)`);
  const samples: BuildSample[] = [];
  for (let round = 0; round < opts.rounds; round += 1) {
    const waited = await waitForQuiet(opts.maxLoad, opts.maxWait);
    const order = round % 2 === 0 ? live() : live().reverse();
    for (const p of order) {
      const load = load1();
      const cold = await timed(p, true);
      if (cold === null) continue;
      const warm = await timed(p, false);
      if (warm === null) continue;
      samples.push({ lane: p.lane.id, round, cold, warm, load, hash: await hashDist(p) });
    }
    log(`[builds] round ${round + 1}/${opts.rounds} (waited ${waited}s for load ≤ ${opts.maxLoad}, now ${load1()})`);
  }
  return { samples: samples.filter((x) => !timedOut.includes(x.lane)), timedOut };
};
