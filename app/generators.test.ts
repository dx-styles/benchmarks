import assert from "node:assert/strict";
import { test } from "node:test";

import { mergeUiClassName } from "./emit.ts";
import { buildScene, DEFAULT_SCALE } from "./scene.ts";

const small = buildScene({ ...DEFAULT_SCALE, features: 6, denseEvery: 3, denseRules: 5, groups: 2, depth: 2, logic: 33, fields: 3 });
const CLASS_BASED = new Set(["dx-styles", "linaria", "vanilla-extract", "panda", "stylex", "css-modules"]);
// styles(f, files): the text the declarations are counted in; decl: one match per declared rule
const LIBS: Record<string, { styles: (i: number, files: Record<string, string>) => string; decl: RegExp; barrels: boolean }> = {
  "dx-styles": { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= css\(/g, barrels: true },
  linaria: { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= css`/g, barrels: true },
  "vanilla-extract": { styles: (i, x) => x[`src/features/f-${i}.css.ts`]!, decl: /= style\(/g, barrels: true },
  panda: { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /= css\(/g, barrels: false },
  stylex: { styles: (i, x) => x[`src/features/f-${i}.tsx`]!, decl: /^  r\d+: \{/gm, barrels: true },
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
    for (const [path, text] of Object.entries(base.files)) {
      assert.equal(out.files[path], path === "src/ui.ts" && CLASS_BASED.has(lib) ? mergeUiClassName(text as string) : text, path);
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
