import { planWeek, loadsAfter, applySwap, fairShare } from '../../packages/rules/src/index.ts';
import { prng } from '../rules/prng.mjs';

export const FIVE_PERSON_HOUSE = Object.freeze({
  members: Object.freeze(['ali', 'ben', 'cora', 'dan', 'eva']),
  chores: Object.freeze([
    { id: 'bathroom-scrub', effort: 3 },
    { id: 'kitchen-deep', effort: 3 },
    { id: 'vacuum-floors', effort: 3 },
    { id: 'dishes-mon', effort: 2 },
    { id: 'dishes-thu', effort: 2 },
    { id: 'laundry-common', effort: 2 },
    { id: 'mop-kitchen', effort: 2 },
    { id: 'stove-wipe', effort: 2 },
    { id: 'bins-general', effort: 1 },
    { id: 'bins-recycling', effort: 1 },
    { id: 'fridge-check', effort: 1 },
    { id: 'hallway-sweep', effort: 1 },
    { id: 'mail-tidy', effort: 1 },
    { id: 'surfaces-wipe', effort: 1 },
  ]),
});

export function fairnessMetrics(loads, members, totalEffort) {
  const share = members.length === 0 ? 0 : totalEffort / members.length;
  const perMember = {};
  let maxDeviationRatio = 0;
  let minLoad = Infinity;
  let maxLoad = -Infinity;

  for (const m of members) {
    const load = loads[m] ?? 0;
    const delta = load - share;
    const ratio = share === 0 ? 0 : Math.abs(delta) / share;
    perMember[m] = { load, delta, deviationPct: ratio * 100 };
    if (ratio > maxDeviationRatio) maxDeviationRatio = ratio;
    if (load < minLoad) minLoad = load;
    if (load > maxLoad) maxLoad = load;
  }

  return {
    fairShare: share,
    perMember,
    maxDeviationRatio,
    maxDeviationPct: maxDeviationRatio * 100,
    spread: members.length === 0 ? 0 : maxLoad - minLoad,
  };
}

export function simulateHouse({
  seed,
  members = FIVE_PERSON_HOUSE.members,
  chores = FIVE_PERSON_HOUSE.chores,
  weeks = 4,
  swapRate = 0.5,
}) {
  const rnd = prng(seed);
  const weekEffort = chores.reduce((s, c) => s + c.effort, 0);
  let loads = Object.fromEntries(members.map((m) => [m, 0]));
  let totalEffort = 0;
  let swapsApplied = 0;
  const weeklyAssignments = [];

  for (let w = 0; w < weeks; w++) {
    let asg = planWeek({ members, chores, loads, weekIndex: w });
    if (chores.length >= 2 && rnd() < swapRate) {
      const a = chores[Math.floor(rnd() * chores.length)].id;
      const b = chores[Math.floor(rnd() * chores.length)].id;
      const swapped = applySwap(asg, a, b);
      if (swapped.ok) {
        asg = swapped.assignments;
        swapsApplied += 1;
      }
    }
    loads = loadsAfter(loads, chores, asg);
    totalEffort += weekEffort;
    weeklyAssignments.push(asg);
  }

  return {
    seed,
    weeks,
    memberCount: members.length,
    weeklyFairShare: fairShare(members.length, chores),
    totalEffort,
    swapsApplied,
    loads,
    weeklyAssignments,
    metrics: fairnessMetrics(loads, members, totalEffort),
  };
}

export function formatFairnessReport(result, thresholdPct = 10) {
  const { seed, weeks, memberCount, totalEffort, swapsApplied, metrics } = result;
  const breakdown = Object.entries(metrics.perMember)
    .map(([m, s]) => `${m}=${s.load} (${s.deviationPct.toFixed(2)}%)`)
    .join(', ');
  return [
    `[rota-sim] seed=${seed} members=${memberCount} weeks=${weeks} totalEffort=${totalEffort} fairShare=${metrics.fairShare.toFixed(2)} swaps=${swapsApplied}`,
    `[rota-sim] loads: ${breakdown}`,
    `[rota-sim] maxDeviation=${metrics.maxDeviationPct.toFixed(2)}% (limit <= ${thresholdPct.toFixed(2)}%, spread=${metrics.spread})`,
  ].join('\n');
}
