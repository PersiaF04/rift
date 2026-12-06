// Neutral placeholder tokens. DESIGN.md has no direction picked yet (#11), so these are
// deliberately plain greys and system type: they carry structure, not a look.
// When the tokens issue lands, replace the values here and keep the role names;
// components read roles only, never raw values.

export const placeholder = true;

export type ColorRole = 'ground' | 'surface' | 'border' | 'text' | 'textMuted' | 'action' | 'onAction' | 'danger' | 'focus';
export type Scheme = 'light' | 'dark';

export const colors: Record<Scheme, Record<ColorRole, string>> = {
  light: {
    ground: '#f5f5f5', surface: '#ffffff', border: '#5c5c5c', text: '#141414', textMuted: '#4a4a4a',
    action: '#262626', onAction: '#ffffff', danger: '#8a1c1c', focus: '#141414',
  },
  dark: {
    ground: '#121212', surface: '#1e1e1e', border: '#a3a3a3', text: '#f0f0f0', textMuted: '#bdbdbd',
    action: '#e6e6e6', onAction: '#141414', danger: '#f2a7a7', focus: '#f0f0f0',
  },
};

export type TypeRole = 'display' | 'title' | 'body' | 'label' | 'caption';

// Base sizes at the default text size; the OS scales them (Dynamic Type, Android font scale).
export const typeScale: Record<TypeRole, { fontSize: number; lineHeight: number; fontWeight: '400' | '600' | '700' }> = {
  display: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  label: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
};

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 6: 24, 8: 32, 12: 48 } as const;
export const radius = { none: 0, sm: 4 } as const;
export const border = { thin: 1, thick: 2 } as const;
export const touchTarget = 44;

export const motion = {
  duration: { instant: 0, fast: 120, base: 200, slow: 320 },
  // Cubic-bezier control points; real curves come with the direction.
  easing: { enter: [0, 0, 0.2, 1], exit: [0.4, 0, 1, 1] },
} as const;
