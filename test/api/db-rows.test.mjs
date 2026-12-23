import test from 'node:test';
import assert from 'node:assert/strict';
import { onlyRow } from '../../services/api/src/db/rows.ts';

test('onlyRow returns the first row and names the statement when there is none', () => {
  assert.deepEqual(onlyRow([{ id: 'a' }, { id: 'b' }], 'appeal decide'), { id: 'a' });
  assert.throws(() => onlyRow([], 'appeal decide'), /^Error: appeal decide: expected a row, got none$/);
});
