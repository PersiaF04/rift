export type VendorRequest = { proofId: string; taskType: string; beforeRef?: string; afterRef?: string };
export type VendorVerdict = { approved: boolean; confidence: number; reason?: string };
export type VendorConfig = { timeoutMs: number; failureThreshold: number; cooldownMs: number };

/** Port: zero-retention vision judging vendor. Real vendor keys are out of scope. */
export interface VisionVendor {
  readonly id: string;
  readonly costCents: number;
  judge(req: VendorRequest, signal: AbortSignal): Promise<VendorVerdict>;
}
