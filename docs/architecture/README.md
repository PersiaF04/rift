# RIFT architecture

<!-- Generated from architecture.yaml by the diagram generator. Do not edit by hand: edit the model and regenerate. -->

> **How to update:** When you add or remove a box or an arrow, edit `docs/architecture/architecture.yaml` and regenerate the diagrams in the same PR.

RIFT is a real-life progression game. The Keeper, an AI game master, opens quests (Rifts) in the player's real rooms through the phone camera, proves the work with layered proof, and ranks players E to S. Households share a fair chore rota; learning (coding, system design, books) is proven through Recall.

## Key

The same key is drawn on every rendered picture; both come from one theme table.

| Kind | Colour | Shape | Meaning |
| --- | --- | --- | --- |
| Person | `#08427B` | rounded box | A human who uses the systems |
| Software system | `#1168BD` | box | One of our own systems |
| External system | `#6B6477` | box | A system someone else runs |
| Container | `#438DD5` | box | A process, service or script we deploy |
| Data store | `#2E7D6F` | cylinder | A database or state files |
| Component | `#85BBF0` | box | A module or group of modules inside a container |

| Line | Meaning |
| --- | --- |
| Solid arrow | A request, call or command |
| Dashed arrow | An event, stream or notification |
| Dashed frame | Boundary of a system, container or deployment node |

Arrows read `verb phrase [technology or protocol]`. Steps in dynamic views are numbered 1, 2, 3, ….

```mermaid
flowchart LR
  k_person(["<b>Person</b><br/>A human who uses the systems"])
  k_system["<b>Software system</b><br/>One of our own systems"]
  k_person ~~~ k_system
  k_external["<b>External system</b><br/>A system someone else runs"]
  k_system ~~~ k_external
  k_container["<b>Container</b><br/>A process, service or script we deploy"]
  k_external ~~~ k_container
  k_database[("<b>Data store</b><br/>A database or state files")]
  k_container ~~~ k_database
  k_component["<b>Component</b><br/>A module or group of modules inside a container"]
  k_database ~~~ k_component
  l_sync_a[" "] -->|"A request, call or command"| l_sync_b[" "]
  l_async_a[" "] -.->|"An event, stream or notification"| l_async_b[" "]
  classDef person fill:#08427B,stroke:#052E56,color:#FFFFFF
  classDef system fill:#1168BD,stroke:#0B4884,color:#FFFFFF
  classDef external fill:#6B6477,stroke:#4D4757,color:#FFFFFF
  classDef container fill:#438DD5,stroke:#2E6295,color:#FFFFFF
  classDef database fill:#2E7D6F,stroke:#1F574D,color:#FFFFFF
  classDef component fill:#85BBF0,stroke:#5D82A8,color:#0B2540
  class k_person person
  class k_system system
  class k_external external
  class k_container container
  class k_database database
  class k_component component
```

## Views

- [RIFT in context](#context) (system context)
- [RIFT containers](#containers) (container)
- [Game API components](#api-components) (component)
- [Flow: a chore is proven and rewarded](#flow-proof) (dynamic)

<a id="context"></a>

## RIFT in context

*System context view* · Scope: RIFT · Picture: [SVG](img/context.svg), [PNG](img/context.png)

The game, its players and the services it depends on.

```mermaid
flowchart TB
  e_player(["<b>Player</b><br/><i>[Person]</i><br/>Clears Rifts, proves real tasks,<br/>learns, and climbs from rank E to<br/>S."])
  e_housemate(["<b>Housemate</b><br/><i>[Person]</i><br/>Shares a household rota#59; confirms<br/>or spot-checks others' chores and<br/>can appeal."])
  e_rift["<b>RIFT</b><br/><i>[Software system: TypeScript,<br/>React Native, Next.js, Postgres]</i><br/>The game, its verification<br/>pipeline and its household rota."]
  e_vision_ai["<b>Vision and judging models</b><br/><i>[External system]</i><br/>Vision-language models<br/>(zero-retention tiers) that judge<br/>redacted proofs on doubt or<br/>appeal, and Claude for the Keeper,<br/>Rank Trials and the council."]
  e_realtime_ai["<b>Real-time voice and vision API</b><br/><i>[External system]</i><br/>Live Keeper conversations#59; the<br/>phone connects with short-lived<br/>tokens the server issues."]
  e_voice_ai["<b>Voice and image generation</b><br/><i>[External system]</i><br/>The Keeper's voices, Ledger<br/>narration and Echo portraits."]
  e_payments["<b>Payments</b><br/><i>[External system]</i><br/>Stripe on the web and App Store /<br/>Google Play billing on mobile,<br/>through one subscription layer."]
  e_identity["<b>Sign-in and device integrity</b><br/><i>[External system]</i><br/>Passkeys, Sign in with Apple and<br/>Google, and App Attest / Play<br/>Integrity for proof captures."]
  e_chat_providers["<b>House group chats</b><br/><i>[External system]</i><br/>Telegram Bot API and WhatsApp<br/>Cloud API#59; opt-in per household,<br/>test chats only until launch,<br/>text-only (never proof images)."]
  e_player -->|"plays with<br/><i>[iOS and Android]</i>"| e_rift
  e_housemate -->|"confirms and appeals chores<br/>in<br/><i>[iOS and Android]</i>"| e_rift
  e_rift -->|"talks to the Keeper live<br/>with a short-lived token<br/><i>[wss]</i>"| e_realtime_ai
  e_rift -->|"signs in and attests each<br/>proof capture<br/><i>[passkeys, App Attest, Play<br/>Integrity]</i>"| e_identity
  e_rift -->|"starts checkouts and<br/>verifies purchases<br/><i>[HTTPS]</i>"| e_payments
  e_payments -.->|"sends subscription webhooks<br/><i>[HTTPS]</i>"| e_rift
  e_rift -->|"judges redacted frames on<br/>doubt or appeal<br/><i>[HTTPS]</i>"| e_vision_ai
  e_rift -->|"posts text-only rota, turns<br/>and results to opted-in test<br/>chats via<br/><i>[HTTPS]</i>"| e_chat_providers
  e_rift -->|"generates narration and<br/>portraits<br/><i>[HTTPS]</i>"| e_voice_ai
  classDef person fill:#08427B,stroke:#052E56,color:#FFFFFF
  classDef system fill:#1168BD,stroke:#0B4884,color:#FFFFFF
  classDef external fill:#6B6477,stroke:#4D4757,color:#FFFFFF
  class e_player,e_housemate person
  class e_rift system
  class e_vision_ai,e_realtime_ai,e_voice_ai,e_payments,e_identity,e_chat_providers external
```

<a id="containers"></a>

## RIFT containers

*Container view* · Scope: RIFT · Picture: [SVG](img/containers.svg), [PNG](img/containers.png)

The app, web, API, workers, gateway and stores, and how they talk.

```mermaid
flowchart TB
  subgraph g_rift["<b>RIFT</b><br/>[Software system: TypeScript, React Native, Next.js,<br/>Postgres]"]
    e_mobile["<b>Mobile app</b><br/><i>[Container: React Native, Expo,<br/>TypeScript, native modules]</i><br/>The Lens (camera), on-device scene<br/>check and redaction, Rifts,<br/>proofs, the rota, ranks and the<br/>system windows."]
    e_web["<b>Web</b><br/><i>[Container: Next.js, React Three<br/>Fiber]</i><br/>Sign-up, the Domain viewer, shared<br/>Ledger webtoons and web payments."]
    e_api["<b>Game API</b><br/><i>[Container: TypeScript modular<br/>monolith]</i><br/>Quests and rota, proof,<br/>progression, households, learning<br/>and social modules#59; awards every<br/>reward."]
    e_proof_workers["<b>Proof workers</b><br/><i>[Container: TypeScript, model<br/>router with circuit breakers]</i><br/>Judge proofs outside transactions,<br/>cheapest confident model first#59;<br/>hold a proof as pending when a<br/>vendor fails."]
    e_realtime["<b>Realtime gateway</b><br/><i>[Container: TypeScript, WebSocket<br/>(wss)]</i><br/>Household and raid presence, live<br/>system windows and leaderboard<br/>updates."]
    e_media_workers["<b>Media workers</b><br/><i>[Container: ffmpeg, TypeScript]</i><br/>Weekly Ledger webtoons and<br/>highlight reels#59; first work to<br/>shed under load."]
    e_notifier["<b>Notifier worker</b><br/><i>[Container: TypeScript, outbox<br/>consumer]</i><br/>Push inbox (APNs/FCM) and opt-in<br/>house-chat Keeper posts (rota,<br/>turns, results#59; text-only, deduped<br/>by outbox pos)."]
    e_db[("<b>Game database</b><br/><i>[Data store: Postgres (managed)]</i><br/>Players, households, quests,<br/>proofs, XP ledger and the outbox#59;<br/>idempotency keys enforced by<br/>unique constraints.")]
    e_cache[("<b>Cache</b><br/><i>[Data store: Redis]</i><br/>Leaderboards fed from the outbox,<br/>rate limits and session presence#59;<br/>rebuildable from Postgres.")]
    e_media_store[("<b>Media store</b><br/><i>[Data store: Encrypted object<br/>storage]</i><br/>Only media a player chose to keep,<br/>purged on schedule#59; live frames<br/>are never stored.")]
  end
  e_player(["<b>Player</b><br/><i>[Person]</i><br/>Clears Rifts, proves real tasks,<br/>learns, and climbs from rank E to<br/>S."])
  e_housemate(["<b>Housemate</b><br/><i>[Person]</i><br/>Shares a household rota#59; confirms<br/>or spot-checks others' chores and<br/>can appeal."])
  e_vision_ai["<b>Vision and judging models</b><br/><i>[External system]</i><br/>Vision-language models<br/>(zero-retention tiers) that judge<br/>redacted proofs on doubt or<br/>appeal, and Claude for the Keeper,<br/>Rank Trials and the council."]
  e_realtime_ai["<b>Real-time voice and vision API</b><br/><i>[External system]</i><br/>Live Keeper conversations#59; the<br/>phone connects with short-lived<br/>tokens the server issues."]
  e_voice_ai["<b>Voice and image generation</b><br/><i>[External system]</i><br/>The Keeper's voices, Ledger<br/>narration and Echo portraits."]
  e_payments["<b>Payments</b><br/><i>[External system]</i><br/>Stripe on the web and App Store /<br/>Google Play billing on mobile,<br/>through one subscription layer."]
  e_identity["<b>Sign-in and device integrity</b><br/><i>[External system]</i><br/>Passkeys, Sign in with Apple and<br/>Google, and App Attest / Play<br/>Integrity for proof captures."]
  e_chat_providers["<b>House group chats</b><br/><i>[External system]</i><br/>Telegram Bot API and WhatsApp<br/>Cloud API#59; opt-in per household,<br/>test chats only until launch,<br/>text-only (never proof images)."]
  e_player -->|"plays with<br/><i>[iOS and Android]</i>"| e_mobile
  e_player -->|"views the Domain and the<br/>Ledger on<br/><i>[browser]</i>"| e_web
  e_housemate -->|"confirms and appeals chores<br/>in<br/><i>[iOS and Android]</i>"| e_mobile
  e_mobile -->|"sends redacted proofs and<br/>actions with client<br/>idempotency keys<br/><i>[HTTPS JSON]</i>"| e_api
  e_mobile -->|"joins household and raid<br/>channels<br/><i>[wss]</i>"| e_realtime
  e_mobile -->|"talks to the Keeper live<br/>with a short-lived token<br/><i>[wss]</i>"| e_realtime_ai
  e_mobile -->|"signs in and attests each<br/>proof capture<br/><i>[passkeys, App Attest, Play<br/>Integrity]</i>"| e_identity
  e_web -->|"reads the Domain and Ledger<br/><i>[HTTPS JSON]</i>"| e_api
  e_api -->|"reads and writes state and<br/>the outbox<br/><i>[SQL]</i>"| e_db
  e_api -->|"checks rate limits and reads<br/>leaderboards<br/><i>[RESP]</i>"| e_cache
  e_api -->|"fetches the Apple and Google<br/>keys that verify sign-in<br/>tokens<br/><i>[JWKS over HTTPS]</i>"| e_identity
  e_api -->|"starts checkouts and<br/>verifies purchases<br/><i>[HTTPS]</i>"| e_payments
  e_payments -.->|"sends subscription webhooks<br/><i>[HTTPS]</i>"| e_api
  e_api -->|"issues short-lived session<br/>tokens for<br/><i>[HTTPS]</i>"| e_realtime_ai
  e_api -.->|"enqueues proof jobs after<br/>commit<br/><i>[Postgres queue]</i>"| e_proof_workers
  e_proof_workers -->|"judges redacted frames on<br/>doubt or appeal<br/><i>[HTTPS]</i>"| e_vision_ai
  e_proof_workers -->|"records verdicts, settles AI<br/>cost and expires lapsed<br/>duels<br/><i>[SQL]</i>"| e_db
  e_db -.->|"feeds leaderboards from the<br/>outbox relay<br/><i>[outbox relay]</i>"| e_cache
  e_db -.->|"streams committed events to<br/><i>[outbox relay]</i>"| e_realtime
  e_db -.->|"streams rota and verdict<br/>events to<br/><i>[outbox relay]</i>"| e_notifier
  e_notifier -->|"reads chat links and records<br/>delivery dedupe in<br/><i>[SQL]</i>"| e_db
  e_notifier -->|"posts text-only rota, turns<br/>and results to opted-in test<br/>chats via<br/><i>[HTTPS]</i>"| e_chat_providers
  e_api -.->|"enqueues Ledger and reel<br/>jobs<br/><i>[Postgres queue]</i>"| e_media_workers
  e_media_workers -->|"generates narration and<br/>portraits<br/><i>[HTTPS]</i>"| e_voice_ai
  e_media_workers -->|"writes kept media<br/><i>[HTTPS]</i>"| e_media_store
  e_media_workers -->|"releases shed reservations<br/><i>[SQL]</i>"| e_db
  classDef person fill:#08427B,stroke:#052E56,color:#FFFFFF
  classDef external fill:#6B6477,stroke:#4D4757,color:#FFFFFF
  classDef container fill:#438DD5,stroke:#2E6295,color:#FFFFFF
  classDef database fill:#2E7D6F,stroke:#1F574D,color:#FFFFFF
  class e_player,e_housemate person
  class e_vision_ai,e_realtime_ai,e_voice_ai,e_payments,e_identity,e_chat_providers external
  class e_mobile,e_web,e_api,e_proof_workers,e_realtime,e_media_workers,e_notifier container
  class e_db,e_cache,e_media_store database
  style g_rift fill:#FFFFFF,stroke:#444444,stroke-dasharray:6 4,color:#222222
```

**Inside RIFT:**

- **Mobile app** [Container: React Native, Expo, TypeScript, native modules]: The Lens (camera), on-device scene check and redaction, Rifts, proofs, the rota, ranks and the system windows.
- **Web** [Container: Next.js, React Three Fiber]: Sign-up, the Domain viewer, shared Ledger webtoons and web payments.
- **Game API** [Container: TypeScript modular monolith]: Quests and rota, proof, progression, households, learning and social modules; awards every reward.
- **Proof workers** [Container: TypeScript, model router with circuit breakers]: Judge proofs outside transactions, cheapest confident model first; hold a proof as pending when a vendor fails.
- **Realtime gateway** [Container: TypeScript, WebSocket (wss)]: Household and raid presence, live system windows and leaderboard updates.
- **Media workers** [Container: ffmpeg, TypeScript]: Weekly Ledger webtoons and highlight reels; first work to shed under load.
- **Notifier worker** [Container: TypeScript, outbox consumer]: Push inbox (APNs/FCM) and opt-in house-chat Keeper posts (rota, turns, results; text-only, deduped by outbox pos).
- **Game database** [Data store: Postgres (managed)]: Players, households, quests, proofs, XP ledger and the outbox; idempotency keys enforced by unique constraints.
- **Cache** [Data store: Redis]: Leaderboards fed from the outbox, rate limits and session presence; rebuildable from Postgres.
- **Media store** [Data store: Encrypted object storage]: Only media a player chose to keep, purged on schedule; live frames are never stored.

<a id="api-components"></a>

## Game API components

*Component view* · Scope: Game API · Picture: [SVG](img/api-components.svg), [PNG](img/api-components.png)

```mermaid
flowchart TB
  subgraph g_api["<b>Game API</b><br/>[Container: TypeScript modular monolith]"]
    e_rules["<b>Game rules package</b><br/><i>[Component: TypeScript (pure, no<br/>I/O)]</i><br/>XP, ranks, proof scoring and fair<br/>rotation#59; shared by the app<br/>(previews) and the server (the<br/>authority)."]
    e_limits["<b>AI limits</b><br/><i>[Component: TypeScript]</i><br/>Per-player and per-device token<br/>buckets, monthly AI cost ceiling,<br/>and media shedding."]
  end
  e_mobile["<b>Mobile app</b><br/><i>[Container: React Native, Expo,<br/>TypeScript, native modules]</i><br/>The Lens (camera), on-device scene<br/>check and redaction, Rifts,<br/>proofs, the rota, ranks and the<br/>system windows."]
  e_db[("<b>Game database</b><br/><i>[Data store: Postgres (managed)]</i><br/>Players, households, quests,<br/>proofs, XP ledger and the outbox#59;<br/>idempotency keys enforced by<br/>unique constraints.")]
  e_cache[("<b>Cache</b><br/><i>[Data store: Redis]</i><br/>Leaderboards fed from the outbox,<br/>rate limits and session presence#59;<br/>rebuildable from Postgres.")]
  e_limits -->|"reserves and settles AI cost<br/><i>[SQL]</i>"| e_db
  e_mobile -->|"previews rewards with<br/><i>[TypeScript import]</i>"| e_rules
  e_limits -->|"consumes token buckets<br/><i>[RESP]</i>"| e_cache
  classDef container fill:#438DD5,stroke:#2E6295,color:#FFFFFF
  classDef database fill:#2E7D6F,stroke:#1F574D,color:#FFFFFF
  classDef component fill:#85BBF0,stroke:#5D82A8,color:#0B2540
  class e_mobile container
  class e_db,e_cache database
  class e_rules,e_limits component
  style g_api fill:#FFFFFF,stroke:#444444,stroke-dasharray:6 4,color:#222222
```

**Inside Game API:**

- **Game rules package** [Component: TypeScript (pure, no I/O)]: XP, ranks, proof scoring and fair rotation; shared by the app (previews) and the server (the authority).
- **AI limits** [Component: TypeScript]: Per-player and per-device token buckets, monthly AI cost ceiling, and media shedding.

<a id="flow-proof"></a>

## Flow: a chore is proven and rewarded

*Dynamic view* · Scope: RIFT · Picture: [SVG](img/flow-proof.svg), [PNG](img/flow-proof.png)

The Keeper opens a Rift, the player does the task, the proof is judged and the rank XP lands.

```mermaid
sequenceDiagram
  autonumber
  actor e_player as Player
  participant e_mobile as Mobile app
  participant e_identity as Sign-in and device integrity
  participant e_api as Game API
  participant e_db as Game database
  participant e_proof_workers as Proof workers
  participant e_vision_ai as Vision and judging models
  participant e_realtime as Realtime gateway
  e_player->>e_mobile: points the Lens at the room and clears the Rift [camera]
  e_mobile->>e_identity: attests the capture with a server nonce [App Attest / Play Integrity]
  e_mobile->>e_api: sends the redacted proof with an idempotency key [HTTPS JSON]
  e_api->>e_db: records the proof, reserves AI budget (or writes witness confirmation if over ceiling) and enqueues judging in one transaction [SQL]
  e_api-->>e_proof_workers: delivers the job after commit [Postgres queue]
  e_proof_workers->>e_vision_ai: asks only when the on-device check is unsure [HTTPS]
  e_proof_workers->>e_db: records the verdict and the XP award [SQL]
  e_db-->>e_realtime: streams the award [outbox relay]
  e_realtime->>e_mobile: plays the system window and rank-up [wss]
```
