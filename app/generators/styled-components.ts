// styled-components app lane: the design system of generators/styled-components.ts,
// features with template-literal styled components in their own .tsx, the design-system
// component extended with `styled(Component)`; tokens interpolated from the `t` object
// through the group's barrel chain.
import { componentName, cssNested, type LaneSource } from "../../generators/common.ts";
import { generate as designSystem } from "../../generators/styled-components.ts";
import { appSource, barrelFiles, barrelImport, componentEl, featureSource, styledTarget, tagOf } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "styled-components";
const interp = (path: string): string => `\${t.${path}}`;

export const generate = (scene: Scene, _options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = barrelFiles(scene, { names: ["t"], from: "../styles/tokens" });
  for (const f of scene.features) {
    const target = styledTarget(f);
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import styled from "styled-components";',
        "",
        `import { t } from "${barrelImport(scene, f)}";`,
        target.import,
        "",
        ...f.rules.map((rule, k) =>
          k === 1
            ? `const Target = styled(${componentName(f.target.slot)})\`\n${cssNested(rule, interp)}\n\`;`
            : `const R${k} = styled.${tagOf(k)}\`\n${cssNested(rule, interp)}\n\`;`,
        ),
      ],
      el: componentEl,
      target: target.jsx,
    });
  }
  return appSource(scene, designSystem(), { mergeUi: false, files });
};
