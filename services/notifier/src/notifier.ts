// Push notifier worker core (E11.R1). Mirrors every notification into the in-app
// inbox first, then routes pushes to APNs or FCM with atomic per-(eventId, token)
// dedup and durable outage retry behind injected ports.

export type NotificationKind =
  | 'rota_turn' | 'rift_waiting' | 'proof_judged' | 'appeal_outcome'
  | 'rank_up' | 'ledger_ready' | 'duel_result';

export type PushPlatform = 'apns' | 'fcm';
export interface PushTarget { platform: PushPlatform; token: string; }

export interface NotificationEvent {
  eventId: string;
  playerId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  deepLink: string;
  createdAt: string;
}

export interface PendingPush { event: NotificationEvent; target: PushTarget; lastError: string; }
export interface PushSender { send(target: PushTarget, event: NotificationEvent): Promise<void>; }

/**
 * Persistence port. Postgres: UNIQUE (event_id) on inbox, UNIQUE (event_id, device_token)
 * on push_deliveries; claimDelivery uses INSERT ... ON CONFLICT DO UPDATE WHERE status = 'failed'
 * so concurrent workers never double-send under READ COMMITTED.
 */
export interface NotifierStore {
  saveInbox(event: NotificationEvent): Promise<'created' | 'duplicate'>;
  targetsFor(playerId: string): Promise<PushTarget[]>;
  claimDelivery(eventId: string, token: string): Promise<boolean>;
  markSent(eventId: string, token: string): Promise<void>;
  markFailed(event: NotificationEvent, target: PushTarget, error: string): Promise<void>;
  listPending(limit: number): Promise<PendingPush[]>;
}

export interface NotifierDeps { store: NotifierStore; apns: PushSender; fcm: PushSender; }
export interface DeliveryCounts { sent: number; skipped: number; failed: number; }
export interface NotifyResult extends DeliveryCounts { inbox: 'created' | 'duplicate'; }

export interface Notifier {
  notify(event: NotificationEvent): Promise<NotifyResult>;
  flushPending(limit?: number): Promise<DeliveryCounts>;
}

export function createNotifier({ store, apns, fcm }: NotifierDeps): Notifier {
  async function deliver(event: NotificationEvent, target: PushTarget): Promise<'sent' | 'skipped' | 'failed'> {
    if (!(await store.claimDelivery(event.eventId, target.token))) return 'skipped';
    const sender = target.platform === 'apns' ? apns : fcm;
    try {
      await sender.send(target, event);
      await store.markSent(event.eventId, target.token);
      return 'sent';
    } catch (e) {
      await store.markFailed(event, target, e instanceof Error ? e.message : String(e));
      return 'failed';
    }
  }

  async function notify(event: NotificationEvent): Promise<NotifyResult> {
    const inbox = await store.saveInbox(event);
    const counts: DeliveryCounts = { sent: 0, skipped: 0, failed: 0 };
    for (const target of await store.targetsFor(event.playerId)) counts[await deliver(event, target)]++;
    return { inbox, ...counts };
  }

  async function flushPending(limit = 100): Promise<DeliveryCounts> {
    const counts: DeliveryCounts = { sent: 0, skipped: 0, failed: 0 };
    for (const item of await store.listPending(limit)) counts[await deliver(item.event, item.target)]++;
    return counts;
  }

  return { notify, flushPending };
}
