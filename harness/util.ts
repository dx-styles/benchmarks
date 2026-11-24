import { execFileSync, spawn } from "node:child_process";
import { loadavg } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
  ms: number;
}

/** A command killed because it ran longer than its `timeoutMs`. */
export class TimeoutError extends Error {}

/**
 * Run a command; reject on a non-zero exit unless `allowFail`. With `timeoutMs` > 0 the
 * command is killed (SIGKILL) once it runs longer, and the promise rejects with TimeoutError.
 */
export const run = (
  cmd: string,
  args: string[],
  opts: { cwd: string; env?: Record<string, string>; allowFail?: boolean; timeoutMs?: number },
): Promise<RunResult> =>
  new Promise((resolve, reject) => {
    const start = performance.now();
    const child = spawn(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer =
      opts.timeoutMs && opts.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill("SIGKILL");
          }, opts.timeoutMs)
        : undefined;
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      const result = { code: code ?? -1, stdout, stderr, ms: performance.now() - start };
      if (timedOut) {
        reject(new TimeoutError(`${cmd} ${args.join(" ")} (in ${opts.cwd}) ran longer than ${opts.timeoutMs} ms`));
      } else if (result.code !== 0 && !opts.allowFail) {
        reject(new Error(`${cmd} ${args.join(" ")} (in ${opts.cwd}) exited ${result.code}:\n${stderr || stdout}`));
      } else {
        resolve(result);
      }
    });
  });

/** What a run writes: results of earlier runs do not change what the next run measures. */
const RUN_OUTPUT = [":(exclude)results", ":(exclude)RESULTS.md"];

/**
 * The short HEAD of the bench repository at `root`, with "+dirty" when its tree differs from it
 * in anything but run output.
 */
export const benchCommit = (root: string): string => {
  const git = (...args: string[]): string =>
    execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    return `${git("rev-parse", "--short", "HEAD")}${git("status", "--porcelain", "--", ".", ...RUN_OUTPUT) ? "+dirty" : ""}`;
  } catch {
    return "uncommitted";
  }
};

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export const load1 = (): number => Math.round((loadavg()[0] ?? 0) * 10) / 10;

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

export const min = (values: number[]): number => Math.min(...values);

export const log = (line: string): void => {
  process.stdout.write(`${line}\n`);
};
