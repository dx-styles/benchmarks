// CSS Modules app lane: the design system of generators/css-modules.ts, each feature's
// classes in a sibling .module.css with tokens as `var()`, so there are no barrels.
import { cssRule, type LaneSource, plainVar } from "../../generators/common.ts";
import { generate as designSystem } from "../../generators/css-modules.ts";
import { appHeader, appSource, featureSource, hostEl, uiTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "css-modules";

export const generate = (scene: Scene, _options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = {};
  for (const f of scene.features) {
    files[`src/features/f-${f.index}.module.css`] = `/* ${appHeader(LIB).slice(3)} */\n${f.rules.map((rule, k) => cssRule(`.r${k}`, rule, plainVar)).join("\n")}\n`;
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: ['import { ui } from "../ui";', `import s from "./f-${f.index}.module.css";`],
      el: hostEl((k) => `className={s.r${k}}`),
      target: uiTarget(f, "s.r1"),
    });
  }
  return appSource(scene, designSystem(), { mergeUi: true, files });
};
