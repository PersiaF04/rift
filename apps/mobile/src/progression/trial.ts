import type { RankTrial, TrialTask } from '../api/types.ts';

export type TrialPhase = 'idle' | 'starting' | 'failed' | 'offline';
const taskNames: Record<TrialTask['taskType'], string> = { chore: 'Chore', coding: 'Coding', reading: 'Reading', study: 'Study', workout: 'Workout' };

export const trialTaskView = (task: TrialTask) => {
  const name = taskNames[task.taskType];
  const statusText = task.status === 'approved' ? 'Approved' : 'Pending';
  return { id: task.id, title: `${name} · Effort ${task.effort} of 3`, statusText, accessibilityLabel: `${name}, effort ${task.effort} of 3, ${statusText}` };
};

const trialAction = (trial: RankTrial, phase: TrialPhase) =>
  phase === 'starting' ? { label: 'Starting trial', busy: true, kind: 'start' as const }
    : trial.status === 'eligible' || trial.status === 'expired' ? { label: 'Begin trial', busy: false, kind: 'start' as const }
      : trial.status === 'passed' ? { label: 'Continue', busy: false, kind: 'rankUp' as const }
        : { label: 'Open quest board', busy: false, kind: 'home' as const };

// A start that failed explains itself first; otherwise the note follows the trial's status.
const trialNote = (trial: RankTrial, phase: TrialPhase) =>
  phase === 'offline' ? 'Resume later. Your trial progress is saved.'
    : phase === 'failed' ? "The trial didn't start. Try again."
      : trial.status === 'open' ? (trial.expiresAt ? `Trial open until ${trial.expiresAt.slice(0, 10)}. You can resume any time.` : 'Trial open. You can resume any time.')
        : trial.status === 'passed' ? `Rank ${trial.targetRank} earned.`
          : trial.status === 'expired' ? 'Your previous trial expired. Begin a new one when ready.'
            : 'Clear every task in the set before the trial expires to promote.';

export function trialView(trial: RankTrial, phase: TrialPhase = 'idle') {
  return {
    kicker: 'RANK TRIAL · YOU HAVE BEEN SUMMONED',
    title: `Rank ${trial.targetRank} Trial`,
    progress: `${trial.tasks.filter((t) => t.status === 'approved').length} of ${trial.tasks.length} tasks approved`,
    tasks: trial.tasks.map(trialTaskView),
    action: trialAction(trial, phase),
    note: trialNote(trial, phase),
  };
}
