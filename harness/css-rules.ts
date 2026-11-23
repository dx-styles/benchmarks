/**
 * The rules of a CSS file as units, for comparing two builds rule by rule: a style rule is its
 * selector list with its body, inside the at-rules around it (`@media (…){.a{…}}`); an at-rule
 * with no rules inside (`@keyframes`, `@font-face`, `@property`) is one unit, and so is a
 * statement (`@import …;`). The order of the units does not count.
 */
const GROUPING = /^@(media|supports|container|layer|scope|document|starting-style)\b/;

/** The text without comments (strings kept as they are). */
const stripComments = (css: string): string => {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!;
    if (quote) {
      out += c;
      if (c === "\\") out += css[++i] ?? "";
      else if (c === quote) quote = null;
    } else if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
    } else {
      if (c === '"' || c === "'") quote = c;
      out += c;
    }
  }
  return out;
};

/** The index of the first of `stops` at or after `from`, outside strings (text.length if none). */
const scan = (text: string, from: number, stops: string): number => {
  let quote: string | null = null;
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (stops.includes(c)) return i;
  }
  return text.length;
};

export const cssUnits = (css: string): string[] => {
  const units: string[] = [];
  const walk = (text: string, around: string[]): void => {
    const wrap = (unit: string): string => `${around.map((p) => `${p}{`).join("")}${unit}${"}".repeat(around.length)}`;
    let i = 0;
    while (i < text.length) {
      const stop = scan(text, i, "{;");
      const prelude = text.slice(i, stop).trim();
      if (stop >= text.length || text[stop] === ";") {
        if (prelude) units.push(wrap(`${prelude}${stop < text.length ? ";" : ""}`));
        i = stop + 1;
        continue;
      }
      let depth = 1;
      let k = stop + 1;
      while (k < text.length && depth > 0) {
        k = scan(text, k, "{}");
        if (k >= text.length) break;
        depth += text[k] === "{" ? 1 : -1;
        k++;
      }
      const body = text.slice(stop + 1, depth === 0 ? k - 1 : k).trim();
      if (GROUPING.test(prelude)) walk(body, [...around, prelude]);
      else units.push(wrap(`${prelude}{${body}}`));
      i = k;
    }
  };
  walk(stripComments(css), []);
  return units;
};

export interface UnitDiff {
  appeared: number;
  appearedBytes: number;
  disappeared: number;
  disappearedBytes: number;
}

/** Units of `after` that `before` does not have, and the other way round, as multisets. */
export const diffUnits = (before: string[], after: string[]): UnitDiff => {
  const left = new Map<string, number>();
  for (const unit of before) left.set(unit, (left.get(unit) ?? 0) + 1);
  const diff: UnitDiff = { appeared: 0, appearedBytes: 0, disappeared: 0, disappearedBytes: 0 };
  for (const unit of after) {
    const n = left.get(unit) ?? 0;
    if (n > 0) left.set(unit, n - 1);
    else {
      diff.appeared++;
      diff.appearedBytes += Buffer.byteLength(unit);
    }
  }
  for (const [unit, n] of left) {
    diff.disappeared += n;
    diff.disappearedBytes += n * Buffer.byteLength(unit);
  }
  return diff;
};
