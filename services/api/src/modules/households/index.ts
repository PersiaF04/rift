// Public surface of the households module. Other modules import only this file.
export const MODULE = "households" as const;

export interface Port {
  readonly module: typeof MODULE;
}
