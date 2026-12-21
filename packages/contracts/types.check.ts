// Compile-time only: fixtures must match the inferred schema types.
import type { Household, Proof, ProofSubmission, RotaWeek } from "./src/index.ts";
import { approvedProof, cameraSubmission, household, rotaWeek } from "./fixtures/index.ts";

export const _household: Household = household;
export const _rota: RotaWeek = rotaWeek;
export const _submission: ProofSubmission = cameraSubmission;
export const _proof: Proof = approvedProof;
