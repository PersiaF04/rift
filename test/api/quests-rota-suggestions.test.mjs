import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestRifts } from '../../services/api/src/modules/quests-rota/index.ts';

test('suggestRifts loads from injected store and ranks at most 3 with rota-turn chore first', async () => {
  const seen = [];
  const store = {
    async listWaitingRifts(playerId) {
      seen.push(playerId);
      return [
        { id: 'study-1', taskType: 'study', effort: 1, waitingMinutes: 600 },
        { id: 'code-1', taskType: 'coding', effort: 1, waitingMinutes: 300 },
        { id: 'read-1', taskType: 'reading', effort: 2, waitingMinutes: 900 },
        { id: 'rota-1', taskType: 'chore', effort: 3, waitingMinutes: 5, rotaTurn: { memberId: 'p1', day: 1 } },
      ];
    },
  };

  const result = await suggestRifts(store, { playerId: 'p1', day: 1, energy: 'low' });
  assert.deepEqual(seen, ['p1']);
  assert.deepEqual(result.map((r) => r.id), ['rota-1', 'study-1', 'code-1']);
});
