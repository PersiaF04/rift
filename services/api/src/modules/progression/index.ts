// Public surface of the progression module. Other modules import only this file.
export const MODULE = "progression" as const;

export interface Port {
  readonly module: typeof MODULE;
}
