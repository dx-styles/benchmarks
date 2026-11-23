// dx-styles app lane: the design system of generators/dx-styles.ts, features with `css()`
// in their own .tsx, tokens through the group's barrel chain to the token contract.
import { jsRule, type LaneSource } from "../../generators/common.ts";
import { generate as designSystem } from "../../generators/dx-styles.ts";
import { appSource, barrelFiles, barrelImport, featureSource, hostEl, uiTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "dx-styles";
const ref = (path: string): string => `t.${path}`;

export const generate = (scene: Scene, options: Record<string, boolean | number | string> = {}): LaneSource => {
  const files: Record<string, string> = barrelFiles(scene, { names: ["t"], from: "../styles/tokens" });
  for (const f of scene.features) {
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import { css } from "dx-styles";',
        "",
        `import { t } from "${barrelImport(scene, f)}";`,
        'import { ui } from "../ui";',
        "",
        ...f.rules.map((rule, k) => `const r${k} = css(${jsRule(rule, ref)});`),
      ],
      el: hostEl((k) => `className={r${k}}`),
      target: uiTarget(f, "r1"),
    });
  }
  return appSource(scene, designSystem("app", options), { mergeUi: true, files });
};
