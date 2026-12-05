# Screens

Every screen has one primary action and designed empty, loading, error and offline states (never raw JSON or a spinner without words). Owner: Devin (apps), against the tokens in `DESIGN.md`.

| # | Screen | Primary action | Empty | Loading | Error / offline |
| --- | --- | --- | --- | --- | --- |
| S1 | Welcome (1–3) | Start | n/a | n/a | Offline: play the tutorial Rift locally |
| S2 | Camera priming | Allow camera | n/a | n/a | Denied: "Play without the camera" path |
| S3 | The Lens | Open a Rift here | "Point at a desk, sink or floor" hint | Scanning shimmer with words | Redaction failed: nothing uploaded, retry |
| S4 | Rift window | Accept | n/a | n/a | Vendor down: Rift from the catalogue |
| S5 | Active Rift | Capture proof | n/a | Timer | Paused when app backgrounds |
| S6 | Proof capture (before/after) | Seal proof | n/a | Upload progress with % | Upload failed: queued offline, sends later |
| S7 | Judging | (wait) | n/a | "The Keeper is checking" with time estimate | Pending verification (never rejected for outage) |
| S8 | Result and seal | Continue | n/a | n/a | Rejected: reason + one-tap appeal |
| S9 | Rank-up ceremony | Continue | n/a | n/a | Reduced-motion version |
| S10 | Home / quest board | Open the top Rift | Sample Rifts for today | Skeleton rows | Cached board offline |
| S11 | Status window (profile, stats, rank) | Start Rank Trial when eligible | New player: what each stat means | Skeleton | Cached |
| S12 | Rank Trial | Begin trial | n/a | n/a | Resume later |
| S13 | Household | Claim my turn | "Invite your house" with link/QR | Skeleton | Cached rota |
| S14 | Rota week view | Swap or claim | No rota yet: create one | Skeleton | Conflict: "Sam claimed it first" |
| S15 | Invite / join | Join house | n/a | n/a | Expired link designed state |
| S16 | Spot-check / confirm | Confirm or question | Nothing to check | n/a | Already confirmed by someone |
| S17 | Appeal | Send appeal | n/a | n/a | Appeal already open |
| S18 | Ledger reader | Share | First week: preview of what's coming | Panel-by-panel reveal | Generation pending |
| S19 | Echo gallery | Open an Echo | Locked silhouettes with hints | Skeleton | Cached |
| S20 | Friends and leaderboards | Challenge to a duel | Invite friends | Skeleton | Cached |
| S21 | Inbox | Open | All clear | Skeleton | Cached |
| S22 | Settings | (list) | n/a | n/a | n/a |
| S23 | Notifications settings | Save | n/a | n/a | n/a |
| S24 | Privacy and data | Export my data | n/a | Export progress | Delete account confirm (typed) |
| S25 | Paywall | Start trial | n/a | Price loading | Store unavailable: try later |
| S26 | Quest library | Add quest | n/a | Skeleton | Cached |
| S27 | Custom quest editor | Save quest | n/a | n/a | Validation inline |
| S28 | Linked services | Connect | None linked | Connecting | Auth failed, retry |
| W1 | Web landing | Join waitlist / get the app | n/a | n/a | n/a |
| W2 | Web account | Manage subscription | n/a | Skeleton | Sign-in expired |
| W3 | Domain viewer | Share | Private profile | Skeleton | Not found designed page |
| W4 | Shared Ledger | Get RIFT | n/a | Skeleton | Expired link page |
| W5 | Legal pages | n/a | n/a | n/a | n/a |
