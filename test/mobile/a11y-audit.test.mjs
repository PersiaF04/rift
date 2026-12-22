import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { nextAnnouncement, shouldAnnounce } from "../../apps/mobile/src/a11y/announce.ts";
import { statusRole } from "../../apps/mobile/src/states/screenState.ts";
import { colors, rankMarkSize, space, touchTarget } from "../../apps/mobile/src/theme/tokens.ts";

// Static half of the #90 audit (docs/design/a11y.md): every .tsx under src, so new screens join automatically.
const root = "apps/mobile/src";
const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []));
const files = Object.fromEntries(walk(root).map((f) => [relative(root, f), readFileSync(f, "utf8")]));
const src = (name) => files[name] ?? assert.fail(`${name} is not audited`);

// Opening tags with their props, brace- and quote-aware so `=>` inside props doesn't end the tag.
const tags = (code) => [...code.matchAll(/<([A-Z][\w.]*)/g)].map((m) => {
  let depth = 0, quote = null, i = m.index + m[0].length;
  for (; i < code.length; i++) {
    const c = code[i];
    if (quote) { if (c === quote) quote = null; } else if ("'\"`".includes(c)) quote = c;
    else if (c === "{") depth++; else if (c === "}") depth--; else if (c === ">" && depth === 0) break;
  }
  return { name: m[1], props: code.slice(m.index, i), line: code.slice(0, m.index).split("\n").length };
});
const each = (fn) => Object.entries(files).flatMap(([file, code]) => tags(code).map((t) => fn(t, file, code)));

test("every screen and the gallery are in the audit and docs/design/a11y.md", () => {
  const screenFiles = Object.keys(files).filter((f) => f.startsWith("screens/")).sort();
  assert.ok(screenFiles.length >= 10, "expected mobile screens under apps/mobile/src/screens");
  for (const f of [...screenFiles, "ui/gallery.tsx", "states/StateView.tsx", "system-window/SystemWindow.tsx"]) src(f);
  const a11yDoc = readFileSync("docs/design/a11y.md", "utf8");
  const auditSection = a11yDoc.split(/^## /m).find((s) => s.startsWith("Per-screen accessibility audit (#90)\n"));
  assert.ok(auditSection, "docs/design/a11y.md missing Per-screen accessibility audit (#90)");
  for (const f of screenFiles) assert.ok(auditSection.includes(`\`${f}\``), `${f} missing from docs/design/a11y.md audit table`);
  for (const line of auditSection.split("\n").filter((l) => l.startsWith("|")).slice(2)) {
    assert.doesNotMatch(line, /\bTBD\b/i, `TBD cell in audit table: ${line}`);
  }
});

test("every interactive element has a screen-reader label (and a role when it's not a kit control)", () => {
  each(({ name, props, line }, file) => {
    if (!/\bon(Press|LongPress|ValueChange|ChangeText)=/.test(props)) return;
    const at = `${file}:${line} <${name}>`;
    if (name === "Button" || name === "PrimaryButton" || name === "GhostButton" || name === "SwitchRow") return assert.match(props, /\blabel=(\{[^}\s]|"[^"]+")/, `${at} has no label`);
    if (name === "ListRow") return assert.match(props, /\btitle=(\{[^}\s]|"[^"]+")/, `${at} has no title`);
    assert.notEqual(name, "Switch", `${at} uses a bare Switch (31pt on iOS); use kit SwitchRow`);
    assert.match(props, /\baccessibilityLabel=/, `${at} has no accessibilityLabel`);
    if (name !== "TextInput") assert.match(props, /\baccessibilityRole=/, `${at} has no role`);
  });
  const button = tags(src("ui/Button.tsx")).find((t) => t.name === "Pressable").props;
  assert.match(button, /accessibilityRole="button"/);
  assert.match(button, /accessibilityLabel=\{label\}/);
  assert.match(button, /accessibilityState=\{\{ disabled \}\}/);
  const rowPressable = tags(src("ui/ListRow.tsx")).find((t) => t.name === "Pressable").props;
  assert.match(rowPressable, /accessibilityRole="button"/);
  assert.match(rowPressable, /accessibilityLabel=\{view\.label\}/);
  const switchRow = tags(src("ui/SwitchRow.tsx")).find((t) => t.name === "Pressable").props;
  assert.match(switchRow, /accessibilityRole="switch"/);
  assert.match(switchRow, /accessibilityLabel=\{label\}/);
  assert.match(switchRow, /accessibilityState=\{\{ checked: value, disabled \}\}/);
  assert.match(src("ui/SwitchRow.tsx"), /accessible=\{false\} importantForAccessibility="no-hide-descendants"/);
});

test("declared touch targets are at least 44pt, and every pressable declares both", () => {
  const resolve = (v, code) => (v === "touchTarget" ? touchTarget
    : v === "box" && code.includes("rankMarkSize[") ? Math.min(...Object.values(rankMarkSize))
      : /^space\[(\d+)\]$/.test(v) ? space[v.slice(6, -1)] : Number(v));
  for (const [file, code] of Object.entries(files)) {
    for (const m of code.matchAll(/\bmin(Height|Width):\s*([\w[\]]+)/g)) {
      assert.ok(resolve(m[2], code) >= 44, `${file}: min${m[1]} ${m[2]} is under 44`);
    }
    if (/<(Pressable|Touchable\w*)\b/.test(code)) {
      assert.match(code, /minHeight:\s*touchTarget/, `${file} has no minHeight`);
      assert.match(code, /minWidth:\s*touchTarget/, `${file} has no minWidth`);
    }
  }
});

test("all text goes through the Text scale and is free to grow with Dynamic Type", () => {
  for (const [file, code] of Object.entries(files)) {
    if (file === "ui/Text.tsx") continue;
    assert.doesNotMatch(code, /\b(fontSize|lineHeight)\s*:/, `${file} hard-codes a font size`);
    assert.doesNotMatch(code, /import \{[^}]*\bText\b[^}]*\} from 'react-native'/, `${file} bypasses ui/Text`);
  }
  for (const [file, code] of Object.entries(files)) {
    assert.doesNotMatch(code, /allowFontScaling=\{false\}|maxFontSizeMultiplier|adjustsFontSizeToFit|numberOfLines/, file);
  }
  const text = src("ui/Text.tsx");
  assert.match(text, /allowFontScaling\b/);
  assert.match(text, /fontSize: type\.fontSize \* textScale/);
  assert.doesNotMatch(src("ui/RankMark.tsx"), /\b(width|height):\s*box\b/, "RankMark fixed box clips Dynamic Type");
  assert.doesNotMatch(src("ui/RankAvatar.tsx"), /outer:\s*\{[^}]*\b(width|height):/, "RankAvatar fixed outer box clips Dynamic Type");
  assert.match(src("screens/FriendsScreen.tsx"), /row:\s*\{[^}]*flexWrap:\s*'wrap'/);
});

test("every file with accessibilityLiveRegion also announces on iOS VoiceOver", () => {
  for (const [file, code] of Object.entries(files)) {
    if (!/accessibilityLiveRegion=/.test(code)) continue;
    assert.match(code, /\buseAnnounce\(|AccessibilityInfo\.announceForAccessibility\(/,
      `${file} uses accessibilityLiveRegion (Android-only) without iOS VoiceOver announcement`);
  }
});

test("StateView exposes its status, alerts and progress to screen readers", () => {
  assert.deepEqual(["empty", "loading", "error", "offline"].map(statusRole), ["text", "text", "alert", "alert"]);
  const view = src("states/StateView.tsx");
  assert.match(view, /accessibilityLiveRegion="polite"/);
  assert.match(view, /accessible accessibilityRole=\{statusRole\(state\.kind\)\} accessibilityLabel=\{view\.status\}/);
  assert.match(view, /<ActivityIndicator accessibilityRole="progressbar" accessibilityLabel=\{view\.title\}/);
  assert.match(view, /useAnnounce\(/);
  each(({ name, props, line }, file) => name === "StateView" && file === "ui/gallery.tsx"
    && assert.match(props, /announce=\{false\}/, `${file}:${line} announces gallery specimen`));
  assert.match(src("ui/SwitchRow.tsx"), /useAnnounce\(note\)/);
});

test("VoiceOver announcements run on iOS only and skip blanks or repeats", () => {
  assert.equal(shouldAnnounce("ios"), true);
  assert.equal(shouldAnnounce("android"), false);
  assert.equal(shouldAnnounce("web"), false);
  assert.equal(nextAnnouncement(undefined, "Offline. No connection"), "Offline. No connection");
  assert.equal(nextAnnouncement("On.", "On."), null);
  assert.equal(nextAnnouncement("On.", "  On.  "), null);
  assert.equal(nextAnnouncement("On.", "Off."), "Off.");
  assert.equal(nextAnnouncement("On.", "   "), null);
  assert.equal(nextAnnouncement("On.", undefined), null);
});

test("every file that animates follows the OS reduced-motion setting", () => {
  for (const [file, code] of Object.entries(files)) {
    if (!/\bAnimated\.|LayoutAnimation|react-native-reanimated|<ActivityIndicator/.test(code)) continue;
    assert.match(code, /useReducedMotion\(\)/, `${file} animates without useReducedMotion`);
  }
  assert.match(src("states/StateView.tsx"), /state\.kind === 'loading' && !reducedMotion/);
  assert.match(src("system-window/SystemWindow.tsx"), /windowMotion\(state, reducedMotion\)/);
});

test("a system window or sheet is modal to VoiceOver except as a gallery specimen", () => {
  assert.match(src("system-window/SystemWindow.tsx"), /accessibilityViewIsModal=\{modal\}/);
  assert.match(src("ui/Sheet.tsx"), /accessibilityViewIsModal=\{modal\}/);
  each(({ name, props, line }, file) => (name === "SystemWindow" || name === "Sheet") && file === "ui/gallery.tsx"
    && assert.match(props, /modal=\{false\}/, `${file}:${line} traps VoiceOver in the specimen`));
  assert.match(src("ui/Toast.tsx"), /accessibilityLiveRegion=\{view\.liveRegion\}/);
});

const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test("muted text and borders on the screen ground meet WCAG AA (text 4.5, UI parts 3)", () => {
  for (const [scheme, c] of Object.entries(colors)) {
    assert.ok(contrast(c.textMuted, c.ground) >= 4.5, `${scheme} textMuted on ground`);
    assert.ok(contrast(c.border, c.ground) >= 3, `${scheme} border on ground`);
  }
});
