// Manhwa System design tokens (DESIGN.md, #11).
// Components read roles only, never raw hex values.

export const placeholder = false;

export type ColorRole = 'ground' | 'surface' | 'border' | 'text' | 'textMuted' | 'action' | 'onAction' | 'danger' | 'focus';
export type Scheme = 'light' | 'dark';
export type RankKey = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';

export const colors: Record<Scheme, Record<ColorRole, string>> = {
  dark: {
    ground: '#090c10', surface: '#111722', border: '#4ea8ba', text: '#eef6fa', textMuted: '#96b0bf',
    action: '#38e8ff', onAction: '#061318', danger: '#ff7a8a', focus: '#38e8ff',
  },
  light: {
    ground: '#f2f6f8', surface: '#ffffff', border: '#3d6b78', text: '#0b141a', textMuted: '#3c5460',
    action: '#085d70', onAction: '#ffffff', danger: '#a61c2e', focus: '#085d70',
  },
};

export const rankColors: Record<RankKey, string> = {
  E: '#9ba8b4', D: '#5ce1a6', C: '#38e8ff', B: '#9ba6ff', A: '#ffa347', S: '#ffd452',
};

export const glow = {
  dark: 'rgba(56, 232, 255, 0.28)',
  light: 'rgba(8, 93, 112, 0.18)',
} as const;

export const fontFamily = {
  display: 'Chakra Petch',
  text: 'IBM Plex Sans',
} as const;

export type TypeRole = 'display' | 'title' | 'body' | 'label' | 'caption';

export const minFontSize = 13;
export const bodyFontSize = 16;

// Max 5 type sizes; no text under 13px, body 16px. OS Dynamic Type multiplies these uncapped.
export const typeScale: Record<TypeRole, { fontSize: number; lineHeight: number; fontWeight: '400' | '600' | '700' }> = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  body: { fontSize: bodyFontSize, lineHeight: 24, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  caption: { fontSize: minFontSize, lineHeight: 18, fontWeight: '400' },
};

export function fontFamilyFor(role: TypeRole): string {
  return role === 'display' || role === 'title' ? fontFamily.display : fontFamily.text;
}

export function typeStyle(role: TypeRole, textScale = 1) {
  const type = typeScale[role];
  const scale = Number.isFinite(textScale) && textScale > 0 ? textScale : 1;
  return {
    ...type,
    fontFamily: fontFamilyFor(role),
    fontSize: Math.max(minFontSize, type.fontSize) * scale,
    lineHeight: type.lineHeight * scale,
  };
}

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 6: 24, 8: 32, 12: 48 } as const;
export const radius = { none: 0, sm: 2, md: 4, lg: 6 } as const;
export const border = { thin: 1, thick: 2 } as const;
export const touchTarget = 44;
export const rankMarkSize = { sm: touchTarget, md: 56, hero: 112 } as const;

export const motion = {
  duration: { instant: 0, fast: 110, base: 180, slow: 300 },
  easing: { enter: [0.16, 1, 0.3, 1], exit: [0.4, 0, 1, 1] },
  reduced: { duration: 0, travel: 0, scale: 1 },
} as const;

// Sound: quiet by default, loud on purpose. UI cues sit below signature moments, stay short,
// and every meaningful cue also has on-screen text (E15.R4, E16.R2).
export const sound = {
  mix: { master: 1, signature: 1, ui: 0.6 },
  maxCueMs: { ui: 80, signature: 600 },
  maxToneGain: 0.9,
} as const;

// Haptics: four patterns only, weight rising with meaning. Reduced motion keeps one haptic per moment.
export type HapticPattern = 'light' | 'medium' | 'heavy' | 'success';
export const haptics = {
  patterns: ['light', 'medium', 'heavy', 'success'] as const satisfies readonly HapticPattern[],
  role: { tap: 'light', reveal: 'medium', impact: 'heavy', complete: 'success' } as const satisfies Record<string, HapticPattern>,
} as const;
