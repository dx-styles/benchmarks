// vanilla-extract app lane: the design system of generators/vanilla-extract.ts, each
// feature's styles in a sibling .css.ts (vanilla-extract does not allow them in .tsx),
// tokens through the group's barrel chain to the theme contract.
import type { LaneSource } from "../../generators/common.ts";
import { generate as designSystem, obj } from "../../generators/vanilla-extract.ts";
import { appHeader, appSource, barrelFiles, barrelImport, featureSource, hostEl, uiTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "vanilla-extract";

export const generate = (scene: Scene, options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = barrelFiles(scene, { names: ["t"], from: "../styles/tokens.css" });
  for (const f of scene.features) {
    files[`src/features/f-${f.index}.css.ts`] = [
      appHeader(LIB),
      'import { style } from "@vanilla-extract/css";',
      "",
      `import { t } from "${barrelImport(scene, f)}";`,
      "",
      ...f.rules.map((rule, k) => `export const r${k} = style(${obj(rule, "  ")});`),
      "",
    ].join("\n");
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: ['import { ui } from "../ui";', `import * as s from "./f-${f.index}.css";`],
      el: hostEl((k) => `className={s.r${k}}`),
      target: uiTarget(f, "s.r1"),
    });
  }
  return appSource(scene, designSystem("app", options), { mergeUi: true, files });
};
