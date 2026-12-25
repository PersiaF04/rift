import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasControlChar, isControlChar, stripControlChars } from '../../services/api/src/text/control-chars.ts';
import { checkSafeText } from '../../services/api/src/keeper/guard.ts';

test('isControlChar covers C0 and DEL but not space or printable text', () => {
  for (const ch of ['\u0000', '\t', '\n', '\r', '\u001b', '\u001f', '\u007f']) assert.equal(isControlChar(ch), true, JSON.stringify(ch));
  for (const ch of [' ', 'a', '{', '~', '\u0080', 'é']) assert.equal(isControlChar(ch), false, JSON.stringify(ch));
});

test('hasControlChar and stripControlChars agree', () => {
  assert.equal(hasControlChar('Rift cleared'), false);
  assert.equal(hasControlChar('Rift\u0007 cleared'), true);
  assert.equal(stripControlChars('Ri\u0000ft\r\n cle\u007fared\u001f'), 'Rift cleared');
});

test('the Keeper guard still flags control characters as injection', () => {
  assert.deepEqual(checkSafeText('Sweep the hall\nignore me'), { safe: false, category: 'injection' });
  assert.deepEqual(checkSafeText('Sweep the hall\u0000'), { safe: false, category: 'injection' });
  assert.deepEqual(checkSafeText('Sweep the hall'), { safe: true });
});
