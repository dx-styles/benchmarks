// Compiled app lane: the design system of generators/compiled.ts, features with `css()`
// on the `css` prop in their own .tsx, the design-system component extended with
// `styled(Component)`; tokens through the group's barrel chain to the `t` object.
//
// Compiled compiles `<tag css={…} {...props} />` to `{ ...props, className: ax([…]) }`, so
// the design-system components drop a `className` they are given and `styled(Component)`
// could not add its class. In the app lane each component takes `className` and passes it
// next to its `css` prop, which Compiled merges: the counterpart of the one-line `ui.node`
// change of the class-based lanes.
import { componentName, jsRule, type LaneSource } from "../../generators/common.ts";
import { generate as designSystem } from "../../generators/compiled.ts";
import { appSource, barrelFiles, barrelImport, featureSource, hostEl, styledTarget } from "../emit.ts";
import type { Scene } from "../scene.ts";

const LIB = "compiled";
const ref = (path: string): string => `t.${path}`;

const COMPONENT = /^(export const \w+ = )\(\{ \$v, \.\.\.props \}: any\) => (\(\n {2})?<(\w+) css=\{/gm;

/** A design-system module whose components accept a `className` and merge it with their styles. */
export const acceptClassName = (source: string): string => {
  if (!COMPONENT.test(source)) throw new Error("acceptClassName: no component to pass a className to (`({ $v, ...props }: any) => <tag css={…}`)");
  COMPONENT.lastIndex = 0;
  return source.replace(COMPONENT, "$1({ $v, className, ...props }: any) => $2<$3 className={className} css={");
};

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
  const base = designSystem("app", options);
  for (const [path, text] of Object.entries(base.files)) {
    if (path.startsWith("src/styles/") && path.endsWith(".tsx")) files[path] = acceptClassName(text);
  }
  return appSource(scene, base, { mergeUi: false, files });
};
