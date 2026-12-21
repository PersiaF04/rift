import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_CADENCE,
  REST_DAY_XP,
  RETURN_BONUS_CAP,
  RETURN_BONUS_PER_LAPSE_DAY,
  applyDay,
  applyDays,
  restDayXp,
  returnBonus,
} from '../../packages/rules/src/rest.ts';
import { xpFor } from '../../packages/rules/src/xp.ts';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('rest day pays a small positive XP below the smallest task and never triggers a return bonus', () => {
  assert.equal(restDayXp(), REST_DAY_XP);
  assert.ok(REST_DAY_XP > 0 && REST_DAY_XP < xpFor('chore', 1));
  const after = applyDay({ totalXp: 50, activeDays: 3, restDays: 0, lapseDays: 0 }, { kind: 'rest' });
  assert.deepEqual(after, {
    state: { totalXp: 55, activeDays: 3, restDays: 1, lapseDays: 0 },
    awardedXp: REST_DAY_XP,
    restXp: REST_DAY_XP,
    returnBonusXp: 0,
  });
});

test('returnBonus scales with lapse days, ignores invalid inputs, and is capped', () => {
  assert.equal(returnBonus(0), 0);
  assert.equal(returnBonus(-3), 0);
  assert.equal(returnBonus(Number.NaN), 0);
  assert.equal(returnBonus(-Infinity), 0);
  assert.equal(returnBonus(1), RETURN_BONUS_PER_LAPSE_DAY);
  assert.equal(returnBonus(2.9), 2 * RETURN_BONUS_PER_LAPSE_DAY);
  assert.equal(returnBonus(100), RETURN_BONUS_CAP);
  assert.equal(returnBonus(Infinity), RETURN_BONUS_CAP);
});

test('lapse never lowers XP or resets activeDays; returning grants the bonus once', () => {
  let s = { totalXp: 120, activeDays: 5, restDays: 1, lapseDays: 0 };
  for (let i = 0; i < 10; i++) {
    const res = applyDay(s, { kind: 'lapse' });
    assert.equal(res.awardedXp, 0);
    assert.equal(res.state.totalXp, 120);
    assert.equal(res.state.activeDays, 5);
    s = res.state;
  }
  // Rest day during a lapse pays rest XP without wiping the pending return bonus.
  const rest = applyDay(s, { kind: 'rest' });
  assert.equal(rest.restXp, REST_DAY_XP);
  assert.equal(rest.state.lapseDays, 10);

  const ret = applyDay(rest.state, { kind: 'active', xp: 20 });
  assert.equal(ret.returnBonusXp, RETURN_BONUS_CAP);
  assert.equal(ret.awardedXp, 20 + RETURN_BONUS_CAP);
  assert.equal(ret.state.activeDays, 6);
  assert.equal(ret.state.lapseDays, 0);

  // Next active day gets no second return bonus.
  const next = applyDay(ret.state, { kind: 'active', xp: 15 });
  assert.equal(next.returnBonusXp, 0);
  assert.equal(next.awardedXp, 15);
});

test('property: no sequence of days lowers XP, loses activeDays, or exceeds RETURN_BONUS_CAP', () => {
  const rand = mulberry32(0x52494654);
  for (let trial = 0; trial < 500; trial++) {
    const initial = {
      totalXp: Math.floor(rand() * 5000),
      activeDays: Math.floor(rand() * 100),
      restDays: Math.floor(rand() * 50),
      lapseDays: Math.floor(rand() * 30),
    };
    const len = 1 + Math.floor(rand() * 60);
    const days = [];
    let state = initial;
    for (let i = 0; i < len; i++) {
      const r = rand();
      const day =
        r < 0.35
          ? { kind: 'lapse' }
          : r < 0.65
            ? { kind: 'rest' }
            : { kind: 'active', xp: r < 0.7 ? -Math.floor(rand() * 100) : r < 0.73 ? Number.NaN : Math.floor(rand() * 120) };
      days.push(day);
      const res = applyDay(state, day);
      assert.ok(res.awardedXp >= 0);
      assert.ok(res.state.totalXp >= state.totalXp);
      assert.ok(res.state.activeDays >= state.activeDays);
      assert.ok(res.state.restDays >= state.restDays);
      assert.ok(res.returnBonusXp >= 0 && res.returnBonusXp <= RETURN_BONUS_CAP);
      state = res.state;
    }
    assert.deepEqual(applyDays(initial, days), state);
  }
  assert.deepEqual(applyDays(INITIAL_CADENCE, []), INITIAL_CADENCE);
});
