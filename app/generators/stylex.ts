// StyleX app lane: the design system of generators/stylex.ts, one `stylex.create` per
// feature in its own .tsx. The features import the `defineVars` groups from the token
// module directly, with no barrels: StyleX names each variable after the file it is
// imported through, so through a re-export chain (even of .stylex.ts files) it names
// variables that nothing defines (265 of 367 at 20 features), and the token
// declarations fall away silently.
import type { LaneSource } from "../../generators/common.ts";
import { generate as designSystem, GROUPS, namespace } from "../../generators/stylex.ts";
import { appSource, featureSource, hostEl, uiTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "stylex";

export const generate = (scene: Scene, _options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = {};
  for (const f of scene.features) {
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import * as stylex from "@stylexjs/stylex";',
        "",
        `import { ${GROUPS.join(", ")} } from "../styles/tokens.stylex";`,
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
