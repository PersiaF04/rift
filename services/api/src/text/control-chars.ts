/** C0 control characters (U+0000–U+001F) and DEL (U+007F), checked by code point so no regex holds raw control ranges. */
export function isControlChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code <= 0x1f || code === 0x7f;
}

export function hasControlChar(text: string): boolean {
  for (const ch of text) if (isControlChar(ch)) return true;
  return false;
}

export function stripControlChars(text: string): string {
  let out = '';
  for (const ch of text) if (!isControlChar(ch)) out += ch;
  return out;
}
