// Public surface of the quests-rota module. Other modules import only this file.
export const MODULE = "quests-rota" as const;

export interface Port {
  readonly module: typeof MODULE;
}
