import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, inflateRawSync } from 'node:zlib';
import { createZip } from '../../services/api/src/privacy/zip.ts';

function readZip(buf) {
  const files = new Map();
  let off = 0;
  while (off + 4 <= buf.length && buf.readUInt32LE(off) === 0x04034b50) {
    const method = buf.readUInt16LE(off + 8);
    const crc = buf.readUInt32LE(off + 14);
    const compSize = buf.readUInt32LE(off + 18);
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nameLen).toString('utf8');
    const body = buf.subarray(off + 30 + nameLen + extraLen, off + 30 + nameLen + extraLen + compSize);
    const raw = method === 8 ? inflateRawSync(body) : body;
    assert.equal(crc32(raw) >>> 0, crc);
    files.set(name, { method, raw });
    off += 30 + nameLen + extraLen + compSize;
  }
  return files;
}

test('packs compressible JSON with deflate and incompressible bytes with store', () => {
  const json = Buffer.from(JSON.stringify({ repeat: 'a'.repeat(200) }));
  const tiny = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  const archive = createZip([{ name: 'data.json', data: json }, { name: 'media/a.jpg', data: tiny }]);
  const files = readZip(archive);
  assert.equal(files.get('data.json').method, 8);
  assert.deepEqual(files.get('data.json').raw, json);
  assert.equal(files.get('media/a.jpg').method, 0);
  assert.deepEqual(files.get('media/a.jpg').raw, Buffer.from(tiny));
});

test('supports UTF-8 names and empty archives, and rejects traversal or duplicates', () => {
  const empty = createZip([]);
  assert.equal(empty.readUInt32LE(0), 0x06054b50);
  const utf8 = readZip(createZip([{ name: 'café.txt', data: Buffer.from('hi') }]));
  assert.equal(utf8.get('café.txt').raw.toString('utf8'), 'hi');
  for (const bad of ['', '/etc/passwd', '../a.txt', 'a/../b.txt', 'a\\b.txt']) {
    assert.throws(() => createZip([{ name: bad, data: new Uint8Array([1]) }]), /invalid zip entry/);
  }
  assert.throws(() => createZip([
    { name: 'dup.txt', data: new Uint8Array([1]) },
    { name: 'dup.txt', data: new Uint8Array([2]) },
  ]), /invalid zip entry/);
});
