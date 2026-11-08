// StyleX app lane: the design system of generators/stylex.ts, one `stylex.create` per
// feature in its own .tsx, the `defineVars` groups through the group's barrel chain
// (each link a .stylex.ts re-export).
import type { LaneSource } from "../../generators/common.ts";
import { generate as designSystem, GROUPS, namespace } from "../../generators/stylex.ts";
import { appSource, barrelFiles, barrelImport, featureSource, hostEl, uiTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "stylex";

export const generate = (scene: Scene, _options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = barrelFiles(scene, { names: GROUPS, from: "../styles/tokens.stylex", fileExt: ".stylex.ts", importExt: ".stylex" });
  for (const f of scene.features) {
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import * as stylex from "@stylexjs/stylex";',
        "",
        `import { ${GROUPS.join(", ")} } from "${barrelImport(scene, f, ".stylex")}";`,
        'import { ui } from "../ui";',
        "",
        `const s = stylex.create({\n${f.rules.map((rule, k) => `  r${k}: ${namespace(rule, "    ")},`).join("\n")}\n});`,
      ],
      el: hostEl((k) => `{...stylex.props(s.r${k})}`),
      target: uiTarget(f, "stylex.props(s.r1).className"),
    });
  }
  return appSource(scene, designSystem(), { mergeUi: true, files });
};
