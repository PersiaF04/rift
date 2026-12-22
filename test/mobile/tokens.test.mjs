import { test } from "node:test";
import assert from "node:assert/strict";

import { bodyFontSize, colors, fontFamily, fontFamilyFor, minFontSize, motion, placeholder, radius, rankColors, space, touchTarget, typeScale, typeStyle } from "../../apps/mobile/src/theme/tokens.ts";

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("Manhwa System tokens are active (no longer placeholders)", () => {
  assert.equal(placeholder, false);
  assert.notEqual(fontFamily.display, fontFamily.text);
  for (const face of Object.values(fontFamily)) assert.doesNotMatch(face, /^(system|inter|sans-serif)$/i);
});

for (const [scheme, c] of Object.entries(colors)) {
  test(`${scheme} Manhwa System colours meet WCAG AA for text and hairline borders`, () => {
    for (const [fg, bg] of [["text", "ground"], ["text", "surface"], ["textMuted", "surface"],
      ["onAction", "action"], ["danger", "surface"], ["border", "surface"]]) {
      const ratio = contrast(c[fg], c[bg]);
      assert.ok(ratio >= 4.5, `${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  });
}

test("rank colours E–S are distinct and meet WCAG AA on the dark panel surface", () => {
  const keys = Object.keys(rankColors);
  assert.deepEqual(keys, ["E", "D", "C", "B", "A", "S"]);
  assert.equal(new Set(Object.values(rankColors)).size, 6);
  for (const [rank, hex] of Object.entries(rankColors)) {
    const ratio = contrast(hex, colors.dark.surface);
    assert.ok(ratio >= 4.5, `Rank ${rank} on dark.surface is ${ratio.toFixed(2)}:1`);
  }
});

test("spacing sits on the 4px grid and radii stay crisp (0–6px, no pills)", () => {
  for (const value of Object.values(space)) assert.equal(value % 4, 0);
  for (const value of Object.values(radius)) assert.ok(value >= 0 && value <= 6, `radius ${value}`);
});

test("at most 5 type sizes, 13px floor, 16px body, 44pt touch target, and reduced-motion fallback", () => {
  assert.ok(Object.keys(typeScale).length <= 5);
  assert.equal(minFontSize, 13);
  assert.equal(bodyFontSize, 16);
  assert.equal(typeScale.body.fontSize, bodyFontSize);
  assert.ok(touchTarget >= 44);
  for (const [role, t] of Object.entries(typeScale)) {
    assert.ok(t.fontSize >= minFontSize, `${role} fontSize ${t.fontSize} < ${minFontSize}`);
    assert.ok(t.lineHeight >= t.fontSize, role);
  }
  assert.equal(fontFamilyFor("display"), fontFamily.display);
  assert.equal(fontFamilyFor("title"), fontFamily.display);
  assert.equal(fontFamilyFor("body"), fontFamily.text);
  assert.equal(fontFamilyFor("label"), fontFamily.text);
  assert.equal(fontFamilyFor("caption"), fontFamily.text);
  assert.equal(typeStyle("caption", 2).fontSize, 26);
  assert.deepEqual(motion.reduced, { duration: 0, travel: 0, scale: 1 });
});
