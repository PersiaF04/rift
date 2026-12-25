import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const screen = readFileSync("apps/mobile/src/screens/FriendsScreen.tsx", "utf8");

test("FriendsScreen's challenge controls pick, send, retry and cancel with one key per challenge", () => {
  assert.match(screen, /if \(challenge\.kind === 'picking'\)/);
  assert.match(screen, /if \(challenge\.kind === 'failed'\) return <Button label=\{view\.action!\} onPress=\{\(\) => onSend\(\{ id: challenge\.opponentId, name: challenge\.opponentName \}\)\} \/>/);
  assert.match(screen, /disabled=\{view\.busy \|\| !available\.length\}\s*onPress=\{\(\) => onPick\(available\[0\]\?\.id\)\}/, "the first tap opens the picker on the first friend");
  assert.match(screen, /onPick=\{\(id\) => \{ key\.current = null;/, "a new pick drops the old challenge's key");
  assert.match(screen, /onCancel=\{\(\) => \{ key\.current = null; setChallenge\(\{ kind: 'idle' \}\); \}\}/);
  assert.match(screen, /key\.current \?\?= newKey\(\);/, "a retry reuses the key made on the first send");
});

test("FriendsScreen shows an invite line on an empty board and a no-friends line on an empty friends scope", () => {
  assert.match(screen, /state\.kind === 'empty' && inviteHandle \? <Text variant="label">\{t\('friends\.yourHandle'/);
  assert.match(screen, /if \(scope === 'friends' && !board\.friends\.length\) return <View style=\{styles\.section\}><Text muted>\{t\('friends\.noFriends'/);
});
