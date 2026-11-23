import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { checkLaneScale } from "../harness/prepare.ts";
import { laneById } from "../harness/lanes.ts";

import { mergeUiClassName } from "./emit.ts";
import { acceptClassName } from "./generators/compiled.ts";
import { buildScene, DEFAULT_SCALE } from "./scene.ts";

const small = buildScene({ ...DEFAULT_SCALE, features: 6, denseEvery: 3, denseRules: 5, groups: 2, depth: 2, logic: 33, fields: 3 });
const CLASS_BASED = new Set(["dx-styles", "linaria", "vanilla-extract", "panda", "stylex", "css-modules"]);
// styles(f, files): the text the declarations are counted in; decl: one match per declared rule
const LIBS: Record<string, { styles: (i: number, files: Record<string, string>) => string; decl: RegExp; barrels: boolean }> = {
  "dx-styles": { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= css\(/g, barrels: true },
  linaria: { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= css`/g, barrels: true },
  "vanilla-extract": { styles: (i, x) => x[`src/features/f-${i}.css.ts`]!, decl: /= style\(/g, barrels: true },
  panda: { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= css\(/g, barrels: false },
  // StyleX names a variable after the file it is imported through, so a barrel would not resolve: direct import
  stylex: { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /^  r\d+: \{/gm, barrels: false },
  "css-modules": { styles: (i, x) => x[`src/features/f-${i}.module.css`]!, decl: /^\.r\d+ \{/gm, barrels: false },
  // component libraries: rule 1 is the `Target = styled(Component)`, the others are own declarations
  compiled: { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= css\(/g, barrels: true },
  emotion: { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= styled\./g, barrels: true },
  "styled-components": { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= styled\./g, barrels: true },
  "next-yak": { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= styled\./g, barrels: false },
};

for (const [lib, expect] of Object.entries(LIBS)) {
  test(`${lib}: design system kept, features in the library's idiom`, async () => {
    const { generate } = await import(`./generators/${lib}.ts`);
    const { generate: ds } = await import(`../generators/${lib}.ts`);
    const out = generate(small, {});
    const base = ds("app", {});
    for (const [path, text] of Object.entries(base.files) as [string, string][]) {
      const kept =
        path === "src/ui.ts" && CLASS_BASED.has(lib)
          ? mergeUiClassName(text)
          : lib === "compiled" && path.startsWith("src/styles/") && path.endsWith(".tsx")
            ? acceptClassName(text)
            : text;
      assert.equal(out.files[path], kept, path);
    }
    assert.deepEqual([out.vite, out.mainImports, out.codegen, out.cleanDirs], [base.vite, base.mainImports, base.codegen, base.cleanDirs]);
    assert.equal(Object.keys(out.files).filter((p) => p.startsWith("src/logic/")).length, 33);
    assert.equal(Object.keys(out.files).filter((p) => p.startsWith("src/tokens/")).length, expect.barrels ? 4 : 0);
    assert.ok(out.files["src/App.tsx"]);
    for (const f of small.features) {
      const tsx = out.files[`src/features/f-${f.index}.tsx`]!;
      assert.ok(tsx, `feature ${f.index}`);
      const own = CLASS_BASED.has(lib) ? f.rules.length : f.rules.length - 1;
      assert.equal(expect.styles(f.index, out.files).match(expect.decl)?.length, own, `rules of feature ${f.index}`);
      assert.equal(tsx.includes(`"../tokens/g${f.group}-1`) || (out.files[`src/features/f-${f.index}.css.ts`] ?? "").includes(`"../tokens/g${f.group}-1"`), expect.barrels);
      if (CLASS_BASED.has(lib)) {
        assert.match(tsx, new RegExp(`ui\\.node\\("${f.target.slot}", "${f.target.variant}"`));
      } else {
        assert.equal(tsx.match(/= styled\(/g)?.length, 1);
        assert.ok(tsx.includes(`<Target $v="${f.target.variant}">`), `target of feature ${f.index}`);
      }
    }
  });
}

test("compiled: every design-system component accepts a className", async () => {
  const { generate: ds } = await import("../generators/compiled.ts");
  const modules = Object.entries(ds("app", {}).files as Record<string, string>).filter(([p]) => p.startsWith("src/styles/") && p.endsWith(".tsx"));
  assert.ok(modules.length > 30);
  for (const [path, text] of modules) {
    const components = text.match(/^export const \w+ = \(\{ \$v, \.\.\.props \}: any\) =>/gm)?.length ?? 0;
    const out = acceptClassName(text);
    assert.equal(out.match(/^export const \w+ = \(\{ \$v, className, \.\.\.props \}: any\) =>/gm)?.length ?? 0, components, path);
    assert.equal(out.match(/<\w+ className=\{className\} css=\{/g)?.length ?? 0, components, path);
    assert.equal(out.split("\n").length, text.split("\n").length, path);
  }
  assert.throws(() => acceptClassName("export const X = 1;"), /className/);
});

// The files of every app lane at the default scale as of commit 3420bb0, before the scene had
// fresh values and responsive variants: those parameters at their defaults change no byte.
const AT_3420BB0: Record<string, string> = {
  "dx-styles": "7bdd618a67c7",
  linaria: "c3c8e51cb105",
  "vanilla-extract": "4848fe6e336d",
  panda: "808eafe3530e",
  stylex: "c116548d1afe",
  compiled: "4254e04800ae",
  emotion: "270670ff603b",
  "styled-components": "ec2de6b7f9ff",
  "next-yak": "fdb304b7870c",
  "css-modules": "93588a322fbb",
};

test("at the default scale every app lane writes the files of 3420bb0", async () => {
  const scene = buildScene(DEFAULT_SCALE);
  for (const [lib, expected] of Object.entries(AT_3420BB0)) {
    const { generate } = await import(`./generators/${lib}.ts`);
    const source = generate(scene, {});
    const hash = createHash("sha256");
    for (const path of Object.keys(source.files).sort()) hash.update(`${path}\0${source.files[path]}\0`);
    hash.update(JSON.stringify(source.vite));
    assert.equal(hash.digest("hex").slice(0, 12), expected, lib);
  }
});

const smallScale = { ...DEFAULT_SCALE, features: 12, denseEvery: 4, denseRules: 6, groups: 2, depth: 2, logic: 66, fields: 3 };

test("fresh values reach the feature styles of every library", async () => {
  const base = buildScene(smallScale);
  const scene = buildScene({ ...smallScale, fresh: 50 });
  const fresh = (i: number): string[] => {
    const all = (s: typeof scene): string[] =>
      s.features[i]!.rules.flatMap((r) => [r.decls, ...Object.values(r.states ?? {})].flatMap((d) => Object.values(d!).map((v) => JSON.stringify(v))));
    const before = all(base);
    return all(scene).flatMap((v, j) => (v === before[j] ? [] : [JSON.parse(v) as string]));
  };
  assert.ok(scene.features.reduce((n, f) => n + fresh(f.index).length, 0) > 20);
  for (const lib of Object.keys(LIBS)) {
    const { generate } = await import(`./generators/${lib}.ts`);
    const out = generate(scene, {});
    for (const f of scene.features) {
      const text = Object.entries(out.files as Record<string, string>).filter(([p]) => p.startsWith(`src/features/f-${f.index}.`)).map(([, t]) => t).join("\n");
      for (const value of fresh(f.index)) assert.ok(text.includes(value), `${lib} feature ${f.index}: ${value}`);
    }
  }
});

test("dx-styles writes the responsive variants as @media keys; other lanes refuse a responsive level", async () => {
  const scene = buildScene({ ...smallScale, responsive: 50 });
  const { generate } = await import("./generators/dx-styles.ts");
  const out = generate(scene, {});
  for (const f of scene.features) {
    const tsx = out.files[`src/features/f-${f.index}.tsx`]!;
    const ranges = f.rules.filter((r) => r.media).length;
    assert.equal(tsx.match(/"@media \(48rem <= width < 80rem\)": \{/g)?.length ?? 0, ranges, `feature ${f.index}`);
    assert.equal(tsx.match(/"@media \(width >= 80rem\)": \{/g)?.length ?? 0, ranges, `feature ${f.index}`);
  }
  assert.ok(scene.features.some((f) => f.rules.some((r) => r.media)));
  const at = { ...smallScale, responsive: 25 };
  for (const id of ["app-dx-styles", "app-dx-styles-atomic"]) checkLaneScale(laneById(id), at);
  for (const id of ["app-linaria", "app-stylex", "app-wyw-dx1.6.0-wyw2.7.2"]) {
    assert.throws(() => checkLaneScale(laneById(id), at), /--responsive applies only to app-dx-styles and app-dx-styles-atomic/, id);
    checkLaneScale(laneById(id), smallScale);
  }
});
