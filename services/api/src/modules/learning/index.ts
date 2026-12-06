// Public surface of the learning module. Other modules import only this file.
export const MODULE = "learning" as const;

export interface Port {
  readonly module: typeof MODULE;
}
