import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { benchCommit } from "./util.ts";

// A run writes results/ and RESULTS.md; the next run of the same session must still name the
// commit it measures without "+dirty", and any other change must still mark it.
test("bench commit: run output does not make the tree dirty, any other change does", () => {
  const dir = mkdtempSync(join(tmpdir(), "bench-commit-"));
  try {
    const git = (...args: string[]): string =>
      execFileSync("git", ["-C", dir, "-c", "user.name=bench", "-c", "user.email=bench@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { encoding: "utf8" }).trim();
    const write = (path: string, text: string): void => {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), text);
    };
    assert.equal(benchCommit(dir), "uncommitted");
    git("init", "--quiet");
    write("harness/cli.ts", "a");
    write("RESULTS.md", "a");
    write("results/old-app.md", "a");
    git("add", ".");
    git("commit", "--quiet", "-m", "base");
    const head = git("rev-parse", "--short", "HEAD");
    assert.equal(benchCommit(dir), head);

    write("results/new-market.json", "{}");
    write("results/new-market.md", "b");
    write("results/old-app.md", "b");
    write("RESULTS.md", "b");
    assert.equal(benchCommit(dir), head);

    write("harness/cli.ts", "b");
    assert.equal(benchCommit(dir), `${head}+dirty`);
    git("checkout", "--quiet", "--", "harness/cli.ts");
    write("notes.md", "b");
    assert.equal(benchCommit(dir), `${head}+dirty`);
    rmSync(join(dir, "notes.md"));
    write("app/results/x.md", "b");
    assert.equal(benchCommit(dir), `${head}+dirty`, "only the results/ at the root is run output");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
