/**
 * The command line, checked before anything is written or installed: every option that
 * would make a run silently differ from what was asked stops it instead.
 */
import { SCALE_FLAGS } from "../app/scene.ts";
import { LANES } from "./lanes.ts";

const OPTIONS = new Set([
  "rounds",
  "fcp",
  "max-load",
  "max-wait",
  "settle",
  "lanes",
  "no-install",
  "from",
  "against",
  "build-timeout",
  ...Object.values(SCALE_FLAGS),
]);

export const optionValue = (args: string[], name: string): string | undefined =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

/** `env` is the process environment: npm keeps the flags it is given before `--` as npm_config_*. */
export const checkOptions = (command: string, args: string[], env: Record<string, string | undefined>): void => {
  if (command === "sweep") {
    const other = args.find((a) => a !== "--no-install");
    if (other) throw new Error(`${other} does not apply to sweep: its points are fixed (app/README.md, "Size sweep")`);
  }
  for (const arg of args) {
    const name = arg.replace(/^--/, "").split("=")[0]!;
    if (!arg.startsWith("--") || !OPTIONS.has(name)) throw new Error(`unknown option ${arg.startsWith("--") ? `--${name}` : arg}`);
  }
  for (const name of OPTIONS) {
    const negated = name.startsWith("no-");
    const value = env[`npm_config_${(negated ? name.slice(3) : name).replace(/-/g, "_")}`];
    const given = args.some((a) => a === `--${name}` || a.startsWith(`--${name}=`));
    if (value !== undefined && !given) {
      const flag = negated ? `--${name}` : `--${name}=${value}`;
      const script = ({ all: "bench", prepare: "prepare-lanes" } as Record<string, string>)[command] ?? `bench:${command}`;
      throw new Error(`${flag} went to npm, not to the bench: put it after --, as in npm run ${script} -- ${flag}`);
    }
  }
  const timeout = optionValue(args, "build-timeout");
  if (timeout !== undefined) {
    if (command !== "app") throw new Error("--build-timeout applies only to app");
    if (!/^\d+(\.\d+)?$/.test(timeout)) throw new Error(`--build-timeout must be a number of seconds (0 turns the limit off), got "${timeout}"`);
  }
  for (const id of optionValue(args, "lanes")?.split(",").filter(Boolean) ?? []) {
    const lane = LANES.find((l) => l.id === id);
    if (!lane) throw new Error(`unknown lane ${id}`);
    if (command === "app" && lane.group !== "app") throw new Error(`${id} is not an app lane`);
    if (!["app", "prepare", "hashes"].includes(command) && lane.group === "app") throw new Error(`${id} is an app lane: run it with app`);
  }
};
