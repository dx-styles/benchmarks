// Compiled app lane: the design system of generators/compiled.ts, features with `css()`
// on the `css` prop in their own .tsx, the design-system component extended with
// `styled(Component)`; tokens through the group's barrel chain to the `t` object.
import { componentName, jsRule, type LaneSource } from "../../generators/common.ts";
import { generate as designSystem } from "../../generators/compiled.ts";
import { appSource, barrelFiles, barrelImport, featureSource, hostEl, styledTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "compiled";
const ref = (path: string): string => `t.${path}`;

export const generate = (scene: Scene, options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = barrelFiles(scene, { names: ["t"], from: "../styles/tokens.ts", importExt: ".ts" });
  for (const f of scene.features) {
    const target = styledTarget(f);
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import { css, styled } from "@compiled/react";',
        "",
        `import { t } from "${barrelImport(scene, f, ".ts")}";`,
        target.import,
        "",
        ...f.rules.map((rule, k) =>
          k === 1 ? `const Target = styled(${componentName(f.target.slot)})(${jsRule(rule, ref)});` : `const r${k} = css(${jsRule(rule, ref)});`,
        ),
      ],
      el: hostEl((k) => `css={r${k}}`),
      target: target.jsx,
    });
  }
  return appSource(scene, designSystem("app", options), { mergeUi: false, files });
};
