export const MODULE = 'progression';

export { grantOnce } from './ledger.ts';
export type { XpGrant } from './ledger.ts';

// Public port of the progression module; other modules import only this file.
export type Port = Record<string, never>;
