// TUNABLE PLACEHOLDERS: balance review owns these numbers.
export const REST_DAY_XP = 5;
export const RETURN_BONUS_PER_LAPSE_DAY = 5;
export const RETURN_BONUS_CAP = 35;

export type DayEvent =
  | { kind: 'active'; xp: number }
  | { kind: 'rest' }
  | { kind: 'lapse' };

export type CadenceState = {
  totalXp: number;
  activeDays: number;
  restDays: number;
  lapseDays: number;
};

export type DayAward = {
  state: CadenceState;
  awardedXp: number;
  restXp: number;
  returnBonusXp: number;
};

export const INITIAL_CADENCE: CadenceState = {
  totalXp: 0,
  activeDays: 0,
  restDays: 0,
  lapseDays: 0,
};

const nonNegativeInt = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

/** Small XP awarded for an intentional rest day. */
export const restDayXp = (): number => REST_DAY_XP;

/** Welcome-back bonus after consecutive lapsed days, capped and never negative. */
export function returnBonus(lapseDays: number): number {
  if (!Number.isFinite(lapseDays)) return lapseDays === Infinity ? RETURN_BONUS_CAP : 0;
  return Math.min(RETURN_BONUS_CAP, Math.max(0, Math.floor(lapseDays)) * RETURN_BONUS_PER_LAPSE_DAY);
}

/**
 * Applies one day to player cadence.
 * Rest pays a small XP; lapses never deduct XP or reset activeDays;
 * returning to active play grants a capped welcome-back bonus.
 */
export function applyDay(state: CadenceState, day: DayEvent): DayAward {
  if (day.kind === 'lapse') {
    return {
      state: { ...state, lapseDays: state.lapseDays + 1 },
      awardedXp: 0,
      restXp: 0,
      returnBonusXp: 0,
    };
  }
  if (day.kind === 'rest') {
    return {
      state: { ...state, totalXp: state.totalXp + REST_DAY_XP, restDays: state.restDays + 1 },
      awardedXp: REST_DAY_XP,
      restXp: REST_DAY_XP,
      returnBonusXp: 0,
    };
  }
  const baseXp = nonNegativeInt(day.xp);
  const bonus = returnBonus(state.lapseDays);
  const awardedXp = baseXp + bonus;
  return {
    state: {
      totalXp: state.totalXp + awardedXp,
      activeDays: state.activeDays + 1,
      restDays: state.restDays,
      lapseDays: 0,
    },
    awardedXp,
    restXp: 0,
    returnBonusXp: bonus,
  };
}

/** Runs a sequence of days in order and returns the final state. */
export function applyDays(initial: CadenceState, days: readonly DayEvent[]): CadenceState {
  return days.reduce((state, day) => applyDay(state, day).state, initial);
}
