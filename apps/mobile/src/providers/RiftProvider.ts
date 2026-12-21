import type {
  ActiveRift, ApiResult, AppealReceipt, IdempotencyKey, LinkedService, PlayerProfile, PlayerStatus, ProfileInput,
  ProofNonce, ProofReceipt, ProofSubmission, QuestBoard, Rift, Verdict, Household,
} from '../api/types.ts';
import type { AuditQueue } from '../audit/sample.ts';

// Everything the app asks of the backend goes through this port. Implementations:
// `replay` (recorded responses, no backend; RIFT_PROVIDERS=replay) and, later, `http`.
// Every action that changes state takes the idempotency key made where the action started,
// so a retry of the same tap can never double-apply (AGENTS.md, DDIA 13).
export interface RiftProvider {
  getQuestBoard(): Promise<ApiResult<QuestBoard>>;
  getRift(riftId: string): Promise<ApiResult<Rift>>;
  acceptRift(riftId: string, key: IdempotencyKey): Promise<ApiResult<ActiveRift>>;
  getProofNonce(riftId: string): Promise<ApiResult<ProofNonce>>;
  submitProof(proof: ProofSubmission, key: IdempotencyKey): Promise<ApiResult<ProofReceipt>>;
  getVerdict(proofId: string): Promise<ApiResult<Verdict>>;
  appeal(proofId: string, key: IdempotencyKey): Promise<ApiResult<AppealReceipt>>;
  getStatus(): Promise<ApiResult<PlayerStatus>>;
  // Sampled redaction audit rows (metadata only). Held locally until an audit worker exists.
  auditQueue(): Promise<ApiResult<AuditQueue>>;
  getHousehold(): Promise<ApiResult<Household | null>>;
  setChatOptIn(on: boolean, key: IdempotencyKey): Promise<ApiResult<Household>>;
  getLinkedServices(): Promise<ApiResult<LinkedService[]>>;
  connectService(serviceId: string, key: IdempotencyKey): Promise<ApiResult<LinkedService>>;
  disconnectService(serviceId: string, key: IdempotencyKey): Promise<ApiResult<LinkedService>>;
  getProfile(): Promise<ApiResult<PlayerProfile | null>>;
  saveProfile(input: ProfileInput, key: IdempotencyKey): Promise<ApiResult<PlayerProfile>>;
}
