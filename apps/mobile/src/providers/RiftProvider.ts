import type {
  AccountSession, ActiveRift, ApiResult, AppealItem, AppealReceipt, AuthRequest, AuthResult, ClaimResult, Duel, DuelAction, DuelActionReceipt, Echo, HouseChatLinkInput, IdempotencyKey, InboxItem, KeeperSettings, KeeperSettingsInput, Ledger, LedgerShare, LinkedService,
  NewQuest, NotificationSettings, PaywallOffer, PlayerProfile, PlayerStatus, ProblemReportReceipt, ProblemReportSubmission, ProfileInput, ProofNonce, ProofReceipt, ProofSubmission,
  QuestBoard, RankTrial, Rift, SocialBoard, Verdict, Household, HouseholdDraft,
} from '../api/types.ts';
import type { AuditQueue } from '../audit/sample.ts';
import type { DataExportReceipt, DeleteReceipt, PrivacySummary } from '../privacy/data.ts';

// Everything the app asks of the backend goes through this port. Implementations:
// `replay` (recorded responses, no backend; RIFT_PROVIDERS=replay) and, later, `http`.
// Every action that changes state takes the idempotency key made where the action started,
// so a retry of the same tap can never double-apply (AGENTS.md, DDIA 13).
export interface RiftProvider {
  getQuestBoard(): Promise<ApiResult<QuestBoard>>;
  addQuest(quest: NewQuest, key: IdempotencyKey): Promise<ApiResult<Rift>>;
  getRift(riftId: string): Promise<ApiResult<Rift>>;
  acceptRift(riftId: string, key: IdempotencyKey): Promise<ApiResult<ActiveRift>>;
  getProofNonce(riftId: string): Promise<ApiResult<ProofNonce>>;
  submitProof(proof: ProofSubmission, key: IdempotencyKey): Promise<ApiResult<ProofReceipt>>;
  getVerdict(proofId: string): Promise<ApiResult<Verdict>>;
  appeal(proofId: string, key: IdempotencyKey): Promise<ApiResult<AppealReceipt>>;
  getAppeals(): Promise<ApiResult<AppealItem[]>>;
  getStatus(): Promise<ApiResult<PlayerStatus>>;
  getRankTrial(): Promise<ApiResult<RankTrial | null>>;
  startRankTrial(key: IdempotencyKey): Promise<ApiResult<RankTrial>>;
  // Sampled redaction audit rows (metadata only). Held locally until an audit worker exists.
  auditQueue(): Promise<ApiResult<AuditQueue>>;
  getHousehold(): Promise<ApiResult<Household | null>>;
  setChatOptIn(on: boolean, key: IdempotencyKey): Promise<ApiResult<Household>>;
  // Replaces the household name, members and chores (resets replay claims; real backend preserves server member ids).
  saveHouseholdRota(name: string, members: Household['members'], chores: string[], key: IdempotencyKey): Promise<ApiResult<Household>>;
  claimSlot(day: number, key: IdempotencyKey): Promise<ApiResult<ClaimResult>>;
  requestSwap(day: number, withMemberId: string, key: IdempotencyKey): Promise<ApiResult<Household>>;
  respondSwap(swapId: string, accept: boolean, key: IdempotencyKey): Promise<ApiResult<Household>>;
  getLinkedServices(): Promise<ApiResult<LinkedService[]>>;
  connectService(serviceId: string, key: IdempotencyKey): Promise<ApiResult<LinkedService>>;
  disconnectService(serviceId: string, key: IdempotencyKey): Promise<ApiResult<LinkedService>>;
  createHousehold(input: HouseholdDraft, key: IdempotencyKey): Promise<ApiResult<Household>>;
  joinHousehold(code: string, key: IdempotencyKey): Promise<ApiResult<Household>>;
  rotateInvite(key: IdempotencyKey): Promise<ApiResult<Household>>;
  linkHouseChat(input: HouseChatLinkInput, key: IdempotencyKey): Promise<ApiResult<Household>>;
  unlinkHouseChat(key: IdempotencyKey): Promise<ApiResult<Household>>;
  reviewSpotCheck(proofId: string, decision: 'confirm' | 'question', key: IdempotencyKey): Promise<ApiResult<Household>>;
  getLedger(): Promise<ApiResult<Ledger | null>>;
  shareLedger(ledgerId: string, key: IdempotencyKey): Promise<ApiResult<LedgerShare>>;
  getPaywallOffer(): Promise<ApiResult<PaywallOffer>>;
  getEchoes(): Promise<ApiResult<Echo[]>>;
  getProfile(): Promise<ApiResult<PlayerProfile | null>>;
  saveProfile(input: ProfileInput, key: IdempotencyKey): Promise<ApiResult<PlayerProfile>>;
  submitProblemReport(report: ProblemReportSubmission, key: IdempotencyKey): Promise<ApiResult<ProblemReportReceipt>>;
  getKeeperSettings(): Promise<ApiResult<KeeperSettings>>;
  saveKeeperSettings(settings: KeeperSettingsInput, key: IdempotencyKey): Promise<ApiResult<KeeperSettings>>;
  getSocial(): Promise<ApiResult<SocialBoard>>;
  challengeDuel(opponentId: string, key: IdempotencyKey): Promise<ApiResult<Duel>>;
  // Accept, decline or cancel a pending duel, or forfeit an active one; a refused move is `invalid` with the server's reason as `code`.
  respondDuel(duelId: string, action: DuelAction, key: IdempotencyKey): Promise<ApiResult<DuelActionReceipt>>;
  getInbox(): Promise<ApiResult<InboxItem[]>>;
  getNotificationSettings(): Promise<ApiResult<NotificationSettings>>;
  saveNotificationSettings(settings: NotificationSettings, key: IdempotencyKey): Promise<ApiResult<NotificationSettings>>;
  getAccount(): Promise<ApiResult<AccountSession>>;
  authenticate(req: AuthRequest, key: IdempotencyKey): Promise<AuthResult>;
  // S24 (E14.R2): what RIFT holds, a JSON + images export, and a 30-day hard delete. Satisfies `PrivacyActions`.
  getPrivacySummary(): Promise<ApiResult<PrivacySummary>>;
  exportData(key: IdempotencyKey): Promise<ApiResult<DataExportReceipt>>;
  deleteAccount(key: IdempotencyKey): Promise<ApiResult<DeleteReceipt>>;
}
