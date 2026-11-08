// Emotion app lane: the design system of generators/emotion.ts, features with
// `@emotion/styled` object styles in their own .tsx, the design-system component extended
// with `styled(Component)`; tokens through the group's barrel chain to the `t` object.
import { componentName, jsRule, type LaneSource } from "../../generators/common.ts";
import { generate as designSystem } from "../../generators/emotion.ts";
import { appSource, barrelFiles, barrelImport, componentEl, featureSource, styledTarget, tagOf } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "emotion";
const ref = (path: string): string => `t.${path}`;

export const generate = (scene: Scene, _options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = barrelFiles(scene, { names: ["t"], from: "../styles/tokens" });
  for (const f of scene.features) {
    const target = styledTarget(f);
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import styled from "@emotion/styled";',
        "",
        `import { t } from "${barrelImport(scene, f)}";`,
        target.import,
        "",
        ...f.rules.map((rule, k) =>
          k === 1 ? `const Target = styled(${componentName(f.target.slot)})(${jsRule(rule, ref)});` : `const R${k} = styled.${tagOf(k)}(${jsRule(rule, ref)});`,
        ),
      ],
      el: componentEl,
      target: target.jsx,
    });
  }
  return appSource(scene, designSystem(), { mergeUi: false, files });
};
