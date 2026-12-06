// Public surface of the social module. Other modules import only this file.
export const MODULE = "social" as const;

export interface Port {
  readonly module: typeof MODULE;
}
