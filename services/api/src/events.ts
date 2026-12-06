// Local payload types. Single seam: becomes re-exports once packages/contracts lands.
export type OutboxEvent = {
  aggregateId: string;
  eventType: string;
  payload: unknown;
  messageId?: string;
};

export type QueueMessage = {
  id: string;
  topic: string;
  aggregateId: string;
  outboxId: number | null;
  payload: unknown;
  leaseToken: string;
};
