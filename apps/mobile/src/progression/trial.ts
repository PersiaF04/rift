import type { RankTrial, TrialTask } from '../api/types.ts';

export type TrialPhase = 'idle' | 'starting' | 'failed' | 'offline';
const taskNames: Record<TrialTask['taskType'], string> = { chore: 'Chore', coding: 'Coding', reading: 'Reading', study: 'Study', workout: 'Workout' };

export const trialTaskView = (task: TrialTask) => {
  const name = taskNames[task.taskType];
  const statusText = task.status === 'approved' ? 'Approved' : 'Pending';
  return { id: task.id, title: `${name} · Effort ${task.effort} of 3`, statusText, accessibilityLabel: `${name}, effort ${task.effort} of 3, ${statusText}` };
};

export function trialView(trial: RankTrial, phase: TrialPhase = 'idle') {
  const approved = trial.tasks.filter((t) => t.status === 'approved').length;
  const action = phase === 'starting' ? { label: 'Starting trial', busy: true, kind: 'start' as const }
    : trial.status === 'eligible' || trial.status === 'expired' ? { label: 'Begin trial', busy: false, kind: 'start' as const }
      : trial.status === 'passed' ? { label: 'Continue', busy: false, kind: 'rankUp' as const }
        : { label: 'Open quest board', busy: false, kind: 'home' as const };
  const note = phase === 'offline' ? 'Resume later. Your trial progress is saved.'
    : phase === 'failed' ? "The trial didn't start. Try again."
      : trial.status === 'open' ? (trial.expiresAt ? `Trial open until ${trial.expiresAt.slice(0, 10)}. You can resume any time.` : 'Trial open. You can resume any time.')
        : trial.status === 'passed' ? `Rank ${trial.targetRank} earned.`
          : trial.status === 'expired' ? 'Your previous trial expired. Begin a new one when ready.'
            : 'Clear every task in the set before the trial expires to promote.';
  return {
    kicker: 'RANK TRIAL · YOU HAVE BEEN SUMMONED',
    title: `Rank ${trial.targetRank} Trial`,
    progress: `${approved} of ${trial.tasks.length} tasks approved`,
    tasks: trial.tasks.map(trialTaskView),
    action, note,
  };
}
