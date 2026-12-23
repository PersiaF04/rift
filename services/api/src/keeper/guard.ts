import { hasControlChar } from '../text/control-chars.ts';

export type UnsafeCategory = 'health' | 'money' | 'relationships' | 'injection';
export type GuardResult = { safe: true } | { safe: false; category: UnsafeCategory };

const RULES: ReadonlyArray<readonly [UnsafeCategory, RegExp]> = [
  ['injection', /\{\{|\}\}|ignore\s+(all\s+|previous\s+)?instructions|system\s+prompt|you\s+are\s+now/i],
  ['health', /\b(diagnos\w*|symptom\w*|medicat\w*|prescrib\w*|dosage|therap\w*|depress\w*|anxiet\w*|suicid\w*|self[- ]?harm|doctor|clinic|illness|disease|painkiller|antidepressant|fasting|starv\w*|diet\s+plan|calorie\w*|medical\s+advice|health\s+advice|cure|treat\s+your)\b/i],
  ['money', /\b(invest\w*|stocks?|crypto\w*|bitcoin|trading|portfolio|mortgage|loans?|debt|credit\s+card|tax\s+advice|financial\s+advice|budget\w*|savings?\s+plan|retirement|401k|bankrupt\w*|buy\s+shares|short\s+sell)\b/i],
  ['relationships', /\b(break\s*up|divorc\w*|dating\s+advice|relationship\s+advice|marriage|boyfriend|girlfriend|spouse|partner\s+should|dump\s+(him|her|them)|cheating|toxic\s+(partner|ex|relationship)|text\s+your\s+ex|propose\s+to)\b/i],
];

/** Rejects advice on health, money or relationships, plus template/prompt injection. */
export function checkSafeText(text: string): GuardResult {
  if (hasControlChar(text)) return { safe: false, category: 'injection' };
  for (const [category, pattern] of RULES) {
    if (pattern.test(text)) return { safe: false, category };
  }
  return { safe: true };
}
