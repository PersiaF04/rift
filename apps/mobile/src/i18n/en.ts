export type PluralForms = { other: string; one?: string; zero?: string; few?: string; many?: string };

// English (default) message catalog for @rift/mobile (E16.R4).
export const en = {
  'state.empty': 'Nothing here yet',
  'state.loading': 'Loading',
  'state.loadingProgress': '{label} {percent}',
  'state.error': 'Something went wrong',
  'state.offline': 'Offline',
  'state.retry': 'Try again',
  'verdict.etaSeconds': { one: '{count} second', other: '{count} seconds' },
  'verdict.etaMinutes': { one: '{count} minute', other: '{count} minutes' },
} as const satisfies Record<string, string | PluralForms>;

export type MessageKey = keyof typeof en;
export type StringKey = { [K in MessageKey]: (typeof en)[K] extends string ? K : never }[MessageKey];
export type PluralKey = { [K in MessageKey]: (typeof en)[K] extends PluralForms ? K : never }[MessageKey];
