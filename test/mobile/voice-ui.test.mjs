import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const voiceBar = readFileSync("apps/mobile/src/voice/VoiceBar.tsx", "utf8");
const stubScreen = readFileSync("apps/mobile/src/screens/StubScreen.tsx", "utf8");
const usability = readFileSync("docs/hands-busy-usability.md", "utf8");

test("VoiceBar is mounted on gameplay screens with live captions and hands-busy controls", () => {
  assert.match(stubScreen, /import \{ VoiceBar \} from '\.\.\/voice\/VoiceBar\.tsx'/);
  assert.match(stubScreen, /<VoiceBar\b/);
  assert.match(voiceBar, /accessibilityLiveRegion="polite"/);
  assert.match(voiceBar, /Hands-busy voice: On/);
  assert.match(voiceBar, /Hands-busy Recall/);
  assert.match(voiceBar, /voicePhrasesFor\(route\)/);
  assert.match(voiceBar, /parseVoiceCommand\(res\.transcript, route\)/);
  assert.match(voiceBar, /u\.onend = finish/);
});

test("hands-busy usability record covers every required voice scenario and honest pending checks", () => {
  for (const term of ["Every primary action", "2-question Recall", "Voice appeal", "Live captions", "Empty board", "Device checks pending"]) {
    assert.ok(usability.includes(term), `usability record missing: ${term}`);
  }
});

test("VoiceBar always shows a caption: the latest line, else a ready line naming this screen's cue", () => {
  const src = readFileSync("apps/mobile/src/voice/VoiceBar.tsx", "utf8");
  assert.match(src, /const caption = snap\.captions\.at\(-1\) \?\? readyCaption\(cue\);/);
  assert.match(src, /readyCaption = \(cue: string \| undefined\) => \(cue \? `Voice ready\. Say "\$\{cue\}" or start hands-busy Recall\.` : 'Voice ready\.'\)/);
  assert.match(src, /snap\.handsBusy\s*\? \{ borderColor: color\.action, borderWidth: border\.thick \}\s*: \{ borderColor: color\.border, borderWidth: border\.thin \}/);
});
