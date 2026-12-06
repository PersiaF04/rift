// Public surface of the proof module. Other modules import only this file.
export const MODULE = "proof" as const;

export interface Port {
  readonly module: typeof MODULE;
}
