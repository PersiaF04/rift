import { test } from "node:test";
import assert from "node:assert/strict";

import { colors, space, touchTarget, typeScale } from "../../apps/mobile/src/theme/tokens.ts";

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

for (const [scheme, c] of Object.entries(colors)) {
  test(`${scheme} placeholder colours meet WCAG AA for text`, () => {
    for (const [fg, bg] of [["text", "ground"], ["text", "surface"], ["textMuted", "surface"],
      ["onAction", "action"], ["danger", "surface"], ["border", "surface"]]) {
      const ratio = contrast(c[fg], c[bg]);
      assert.ok(ratio >= 4.5, `${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  });
}

test("spacing sits on the 4px set", () => {
  for (const value of Object.values(space)) assert.equal(value % 4, 0);
});

test("touch targets are at least 44pt and line heights fit their text", () => {
  assert.ok(touchTarget >= 44);
  for (const [role, t] of Object.entries(typeScale)) assert.ok(t.lineHeight >= t.fontSize, role);
});
