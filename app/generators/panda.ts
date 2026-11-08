// Panda app lane: the design system of generators/panda.ts, features with `css()` in
// their own .tsx. Panda's tokens are paths in the style objects (`{colors.accent600}`),
// not JS values, so there are no barrels.
import type { LaneSource } from "../../generators/common.ts";
import { generate as designSystem, obj } from "../../generators/panda.ts";
import { appSource, featureSource, hostEl, uiTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "panda";

export const generate = (scene: Scene, _options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = {};
  for (const f of scene.features) {
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import { css } from "../../styled-system/css";',
        'import { ui } from "../ui";',
        "",
        ...f.rules.map((rule, k) => `const r${k} = css(${obj(rule, "  ")});`),
      ],
      el: hostEl((k) => `className={r${k}}`),
      target: uiTarget(f, "r1"),
    });
  }
  return appSource(scene, designSystem(), { mergeUi: true, files });
};
