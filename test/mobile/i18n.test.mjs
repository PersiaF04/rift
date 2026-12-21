import { test } from "node:test";
import assert from "node:assert/strict";

import { createI18n, formatDate, formatNumber, formatPercent, formatWeekday, plural, t } from "../../apps/mobile/src/i18n/index.ts";
import { verdictLines } from "../../apps/mobile/src/result/verdict.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

test("English catalog resolves strings and interpolates parameters", () => {
  assert.equal(t("state.loading"), "Loading");
  assert.equal(t("state.loadingProgress", { label: "Scanning", percent: formatPercent(0.426) }), "Scanning 43%");
});

test("plurals follow Intl.PluralRules for English and other locales", () => {
  assert.equal(plural("verdict.etaSeconds", 1), "1 second");
  assert.equal(plural("verdict.etaSeconds", 45), "45 seconds");
  assert.equal(plural("verdict.etaMinutes", 1), "1 minute");
  assert.equal(plural("verdict.etaMinutes", 2), "2 minutes");

  const pl = createI18n("pl", {
    en: { items: { one: "{count} item", other: "{count} items" } },
    pl: { items: { one: "{count} rzecz", few: "{count} rzeczy", many: "{count} rzeczy (wiele)", other: "{count} rzeczy" } },
  });
  assert.equal(pl.plural("items", 1), "1 rzecz");
  assert.equal(pl.plural("items", 3), "3 rzeczy");
  assert.equal(pl.plural("items", 5), "5 rzeczy (wiele)");
});

test("numbers and percentages format through Intl.NumberFormat per locale", () => {
  assert.equal(formatNumber(1250), "1,250");
  assert.equal(formatPercent(0.426), "43%");
  assert.equal(formatPercent(3), "100%");
  assert.equal(formatPercent(-1), "0%");

  const de = createI18n("de-DE", { en: { xp: "{n} XP" } });
  assert.equal(de.formatNumber(1250), "1.250");
  assert.equal(de.t("xp", { n: 1250 }), "1.250 XP");
});

test("dates and weekdays format through Intl.DateTimeFormat per locale", () => {
  assert.equal(formatDate("2026-12-28T00:00:00Z"), "Dec 28, 2026");
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((d) => formatWeekday(d)), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.throws(() => formatDate("not-a-date"), /Invalid date/);

  const fr = createI18n("fr-FR", { en: { due: "Due {date}" } });
  assert.equal(fr.formatWeekday(0), "lun.");
  assert.match(fr.t("due", { date: new Date("2026-12-28T00:00:00Z") }), /28.*2026/);
});

test("missing keys in a locale fall back to base language then English, and unknown keys throw", () => {
  const i18n = createI18n("fr-CA", {
    en: { a: "English A", b: "English B", c: "English C" },
    fr: { b: "French B" },
    "fr-CA": { c: "Canadian C" },
  });
  assert.equal(i18n.t("a"), "English A");
  assert.equal(i18n.t("b"), "French B");
  assert.equal(i18n.t("c"), "Canadian C");
  i18n.setLocale("en");
  assert.equal(i18n.locale, "en");
  assert.equal(i18n.t("c"), "English C");
  assert.throws(() => i18n.t("missing"), /Missing i18n key/);
});

test("runtime screens format dates, grouped numbers and singular/plural durations through i18n", async () => {
  assert.deepEqual(verdictLines({ proofId: "p1", status: "approved", xpAwarded: 1250 }), ["Approved, 1,250 XP"]);
  assert.match(verdictLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 1 })[1], /about 1 second$/);
  assert.match(verdictLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 60 })[1], /about 1 minute$/);
  const invite = await loadScreen("Invite", createReplayProvider({ scenario: "normal", sleep: async () => {} }));
  assert.match(invite.data.lines[2], /^Expires [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
});
