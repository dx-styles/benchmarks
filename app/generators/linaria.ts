// Linaria app lane: the design system of generators/linaria.ts, features with `css`
// templates in their own .tsx, tokens interpolated from the evaluated `t` object through
// the group's barrel chain.
import { cssNested, type LaneSource } from "../../generators/common.ts";
import { generate as designSystem } from "../../generators/linaria.ts";
import { appSource, barrelFiles, barrelImport, featureSource, hostEl, uiTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "linaria";
const interp = (path: string): string => `\${t.${path}}`;

export const generate = (scene: Scene, options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = barrelFiles(scene, { names: ["t"], from: "../styles/tokens" });
  for (const f of scene.features) {
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import { css } from "@linaria/core";',
        "",
        `import { t } from "${barrelImport(scene, f)}";`,
        'import { ui } from "../ui";',
        "",
        ...f.rules.map((rule, k) => `const r${k} = css\`\n${cssNested(rule, interp)}\n\`;`),
      ],
      el: hostEl((k) => `className={r${k}}`),
      target: uiTarget(f, "r1"),
    });
  }
  return appSource(scene, designSystem("app", options), { mergeUi: true, files });
};
