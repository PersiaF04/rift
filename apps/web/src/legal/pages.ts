export type LegalSlug = 'terms' | 'privacy' | 'cookies' | 'data-inventory';
export type LegalSection = { readonly heading: string; readonly body: string };
export type LegalDoc = {
  readonly slug: LegalSlug;
  readonly title: string;
  readonly summary: string;
  readonly updatedAt: string;
  readonly sections: readonly LegalSection[];
};

const UPDATED = '2026-12-21';
const sec = (heading: string, body: string): LegalSection => ({ heading, body });

export const LEGAL_DOCS: readonly LegalDoc[] = [
  {
    slug: 'terms', title: 'Terms of Service', updatedAt: UPDATED,
    summary: 'Plain rules for playing RIFT, proving tasks and managing subscriptions.',
    sections: [
      sec('Eligibility', 'You must be at least 13 years old to create an account. RIFT is a game for personal and household play, not medical or workplace monitoring.'),
      sec('Honest play and rewards', 'The server decides every XP award and rank promotion. Rejected proofs can be appealed in one tap; outages hold proofs as pending rather than rejecting them.'),
      sec('Subscriptions', 'Free play covers solo play, one household and core quests. Paid tiers bill via Stripe on the web or your app store on mobile and cancel in two taps.'),
    ],
  },
  {
    slug: 'privacy', title: 'Privacy Notice', updatedAt: UPDATED,
    summary: 'How RIFT protects your rooms, redacts frames on device and honours your data rights.',
    sections: [
      sec('On-device redaction', 'Faces and sensitive regions are redacted on your phone before upload. If on-device redaction fails, nothing leaves the phone.'),
      sec('Zero-retention AI', 'When a proof needs AI judging, redacted frames go only to zero-retention vendor tiers that do not train on or keep your data.'),
      sec('Your rights', 'Export your full account (JSON and kept images) or delete your account at any time. Deletions are hard-deleted within 30 days, keeping only minimal audit tombstones.'),
    ],
  },
  {
    slug: 'cookies', title: 'Cookie Choices', updatedAt: UPDATED,
    summary: 'Optional cookies are declined by default. Necessary cookies keep sign-in and your consent choice working.',
    sections: [
      sec('Necessary cookies (always on)', 'Used for session security, sign-in state and remembering your cookie choice. They cannot be turned off.'),
      sec('Analytics cookies (off by default)', 'Privacy-preserving funnel metrics with no images and no free text. Off until you explicitly opt in, and reversible here at any time.'),
    ],
  },
  {
    slug: 'data-inventory', title: 'Data Inventory Summary', updatedAt: UPDATED,
    summary: 'Every store RIFT uses, what it holds and when it is purged.',
    sections: [
      sec('Phone (on device)', 'Live camera frames stay on device and are never stored raw. Redaction runs locally and fails closed if it cannot verify a frame.'),
      sec('Game database (Postgres)', 'Account profile, households, quests, rota claims, proof verdicts, XP ledger and appeals. Exported as JSON on request and hard-deleted within 30 days of deletion.'),
      sec('Encrypted media store', 'Stores only redacted proof or Ledger media you chose to keep, encrypted at rest and purged on schedule.'),
      sec('Cache and AI vendors', 'Redis holds rebuildable leaderboards and rate-limit counters. External AI vendors operate on zero-retention tiers only.'),
    ],
  },
];

const bySlug = new Map<string, LegalDoc>(LEGAL_DOCS.map((d) => [d.slug, d]));
export const LEGAL_SLUGS: readonly LegalSlug[] = LEGAL_DOCS.map((d) => d.slug);
export const getLegalDoc = (slug: string): LegalDoc | null => bySlug.get(slug) ?? null;
