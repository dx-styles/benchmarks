// next-yak app lane: the design system of generators/next-yak.ts, features with
// template-literal styled components in their own .tsx, the design-system component
// extended with `styled(Component)`. next-yak templates must be static, so tokens are
// `var()` text and there are no barrels.
import { componentName, cssNested, type LaneSource, plainVar } from "../../generators/common.ts";
import { generate as designSystem } from "../../generators/next-yak.ts";
import { appSource, componentEl, featureSource, styledTarget, tagOf } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "next-yak";

export const generate = (scene: Scene, _options: Record<string, boolean | number> = {}): LaneSource => {
  const files: Record<string, string> = {};
  for (const f of scene.features) {
    const target = styledTarget(f);
    files[`src/features/f-${f.index}.tsx`] = featureSource(scene, f, LIB, {
      head: [
        'import { styled } from "next-yak";',
        "",
        target.import,
        "",
        ...f.rules.map((rule, k) =>
          k === 1
            ? `const Target = styled(${componentName(f.target.slot)})\`\n${cssNested(rule, plainVar)}\n\`;`
            : `const R${k} = styled.${tagOf(k)}\`\n${cssNested(rule, plainVar)}\n\`;`,
        ),
      ],
      el: componentEl,
      target: target.jsx,
    });
  }
  return appSource(scene, designSystem(), { mergeUi: false, files });
};
