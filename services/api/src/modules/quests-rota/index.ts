export const MODULE = 'quests-rota';

// Public port of the quests-rota module; other modules import only this file.
export type Port = Record<string, never>;

export { ROOMS, CADENCES, CatalogueError, parseChore, loadCatalogue, choresByRoom, choreById, choreXp, toRotaItems } from './catalogue.ts';
export type { Room, Cadence, Chore, RotaChore, CatalogueFs } from './catalogue.ts';

export { TASK_TYPES, PROOF_KINDS, MAX_TITLE_LENGTH, createVerificationGate, allowedProofKinds, validateCustomQuest, createMemoryCustomQuestStore, createCustomQuest } from './custom-quests.ts';
export type { VerificationGate, CustomQuestErrorReason, CreateCustomQuestInput, CustomQuest, ValidationResult, CustomQuestStore, CustomQuestDeps, CreateCustomQuestResult } from './custom-quests.ts';
export { createPgCustomQuestStore } from './pg-custom-quests.ts';

export { suggestRifts } from './suggestions.ts';
export type { SuggestionStore } from './suggestions.ts';

export { boardRoutes, dailyBoard } from './board-routes.ts';
export type { BoardRift, BoardRouteDeps } from './board-routes.ts';
export { acceptRoutes, createPgRiftStarts } from './accept-routes.ts';
export { questRoutes } from './quest-routes.ts';
export type { QuestRouteDeps } from './quest-routes.ts';
export type { AcceptRouteDeps, RiftStarts } from './accept-routes.ts';
