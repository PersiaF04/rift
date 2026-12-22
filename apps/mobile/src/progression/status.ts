import type { PlayerStatus, Rank, Stat, StatusHistoryItem } from '../api/types.ts';

export const STAT_MAX = 20;
export const statOrder: readonly Stat[] = ['discipline', 'focus', 'order', 'knowledge', 'vitality'];

export const statDescriptions: Record<Stat, { name: string; meaning: string }> = {
  discipline: { name: 'Discipline', meaning: 'Grows from daily chores and steady follow-through.' },
  focus: { name: 'Focus', meaning: 'Grows from deep work and coding Rifts.' },
  order: { name: 'Order', meaning: 'Grows from keeping rooms and rotas clear.' },
  knowledge: { name: 'Knowledge', meaning: 'Grows from study, reading and Recall checks.' },
  vitality: { name: 'Vitality', meaning: 'Grows from movement and rest-day check-ins.' },
};

const rankStep: Record<Rank, Exclude<Rank, 'E'> | null> = { E: 'D', D: 'C', C: 'B', B: 'A', A: 'S', S: null };
export const nextRankFor = (rank: Rank) => rankStep[rank];

export const statGuide = () =>
  statOrder.map((stat) => ({ stat, ...statDescriptions[stat], accessibilityLabel: `${statDescriptions[stat].name}. ${statDescriptions[stat].meaning}` }));

export const statAccessibilityLabel = (stat: Stat, value: number, max = STAT_MAX) =>
  `${statDescriptions[stat].name}, ${value} of ${max}. ${statDescriptions[stat].meaning}`;

export type StatusView = {
  isNewPlayer: boolean;
  rank: Rank;
  xpLine: string;
  stats: { stat: Stat; name: string; value: number; max: number; accessibilityLabel: string }[];
  history: StatusHistoryItem[];
  trialAction: { label: string; enabled: boolean; note: string };
};

export function statusView(status: PlayerStatus): StatusView {
  const next = nextRankFor(status.rank);
  const history = status.history ?? [];
  const stats = statOrder.map((stat) => ({
    stat, name: statDescriptions[stat].name, value: status.stats[stat], max: STAT_MAX,
    accessibilityLabel: statAccessibilityLabel(stat, status.stats[stat]),
  }));
  const trialAction = status.openTrial && next
    ? { label: 'Resume Rank Trial', enabled: true, note: `Your Rank ${next} Trial is open.` }
    : status.trialEligible && next
      ? { label: 'Start Rank Trial', enabled: true, note: `Eligible for the Rank ${next} Trial.` }
      : !next
        ? { label: 'Start Rank Trial', enabled: false, note: 'Rank S reached.' }
        : { label: 'Start Rank Trial', enabled: false, note: `${status.xpToNextRank} XP to unlock the Rank ${next} Trial.` };
  return {
    isNewPlayer: status.xp === 0 && history.length === 0,
    rank: status.rank,
    xpLine: next ? `${status.xp} XP · ${status.xpToNextRank} to Rank ${next}` : `${status.xp} XP · Max rank reached`,
    stats, history, trialAction,
  };
}
