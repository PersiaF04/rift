<h1 align="center">RIFT</h1>

<p align="center"><b>Your real life is the dungeon.</b><br>
The Keeper sees your rooms through your phone, opens Rifts where work is waiting, proves you really did it, and ranks you from E to S.</p>

<p align="center">
  <a href="https://github.com/PersiaF04/rift/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/PersiaF04/rift/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="kind: product" src="https://img.shields.io/badge/kind-product-2b6cb0">
  <img alt="Node 22" src="https://img.shields.io/badge/Node-22-339933?logo=node.js&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white">
  <img alt="React Native with Expo" src="https://img.shields.io/badge/React%20Native-Expo-000020?logo=expo&logoColor=white">
  <img alt="Postgres" src="https://img.shields.io/badge/Postgres-managed-4169e1?logo=postgresql&logoColor=white">
  <img alt="status: building the first playable" src="https://img.shields.io/badge/status-first%20playable-f59e0b">
</p>

## At a glance

![RIFT architecture: clients (mobile app with camera and on-device redaction, web Domain, the Keeper in the house group chat) reach an API gateway and a realtime gateway; one modular game core holds quests and rota, proof, progression, households, learning and social, with an outbox feeding an event bus; proof, media and notifier workers call the AI providers; Postgres, read replicas, encrypted object storage and per-purpose keys hold the data](docs/architecture/overview.svg)

Hand-drawn from the team's book notes (Clean Architecture, DDIA, SRE, Real-World Cryptography). Open [`overview.excalidraw`](docs/architecture/overview.excalidraw) at [excalidraw.com](https://excalidraw.com) to edit it.

## What it feels like

> You point your phone at your desk. A system window snaps in: **"A Rift has opened. Clear the desk. Rank D. 40 XP."**
> You clear it. Before and after seal together with a hit of impact lettering and a sound. The XP rolls up.
> Sunday night, your week comes back as a webtoon: your real chores and wins, drawn as panels, narrated by the Keeper.

## The loop

| | | |
| --- | --- | --- |
| **1. See** | The Lens reads the room on the phone; faces, screens and documents are redacted before anything leaves it. | The Keeper opens a Rift over what needs doing. |
| **2. Do** | You do the real thing: the dishes, a LeetCode problem, a chapter, a system design mock. | Energy-aware: rest days still pay. |
| **3. Prove** | Before and after capture, linked services, a housemate's tap, or a spoken Recall check. | Camera proof pays full XP only for task types that pass a measured accuracy gate; an appeal is one tap away, and its outcome, spot-check requests and Keeper notices land in the Inbox. |
| **4. Rise** | The server awards XP with the shared rules; the rank-up plays. | E, D, C, B, A, S, each gated by a Rank Trial. |

## Why it's different

| Most habit and chore apps | RIFT |
| --- | --- |
| Trust a checkbox | Prove the work, with layers that are hard to fake |
| Points on a dashboard | A game: Rifts, ranks, Rank Trials, system windows and Echoes that grow from your history |
| One person, one list | Households: a fair weekly rota by effort, spot-checks, co-op |
| Chores *or* learning | One rank for the whole grind: chores, coding, system design, books |

## How a proof becomes XP

![The proof flow: the player clears the Rift; the capture is attested with a server nonce; the redacted proof is sent with an idempotency key; the API records it and enqueues judging in one transaction; a proof worker asks a cloud model only when the on-device check is unsure; the verdict and XP are recorded; the outbox streams the award; the phone plays the system window and rank-up](docs/architecture/img/flow-proof.png)

The rules behind it (from the judge panel, all in [`AGENTS.md`](AGENTS.md)): the server decides every reward; one reward per proof (client idempotency key plus a unique constraint); AI calls never run inside a transaction; a vendor outage holds a proof as pending, never rejects it.

## Status: building the first playable

One complete loop, all real: a Rift from the camera, proof, judging, rank XP, the household rota and subscriptions. Built in this order:

- [ ] #2 Workspaces, TypeScript, lint and tests
- [ ] #3 Shared API contracts and fixtures
- [ ] #4 Game rules: XP, ranks E to S, proof scoring, fair rota
- [ ] #5 Game API, Postgres schema and outbox
- [ ] #6 Households and the weekly rota
- [ ] #7 Proof submission, judging queue, model router and fallbacks
- [ ] #8 Verification gate and evaluation harness
- [ ] #9 AI cost ceiling and rate limits
- [ ] #10 Outbox relay, leaderboards and realtime gateway
- [ ] #11 Three art directions, Persia picks (manhwa system UI leads)
- [ ] #12 Mobile shell and system windows
- [ ] #13 The Lens: on-device redaction and before/after proof
- [ ] #14 Signature moments: Rift opening, proof seal, rank-up
- [ ] #15 Web landing, waitlist, legal pages and subscriptions
- [ ] #16 10-second test and first-playable checklist

## Demo

Screenshots, the walkthrough video and the live link land here as the first playable comes together.

## Architecture

| Part | Stack |
| --- | --- |
| Mobile app | React Native, Expo, TypeScript, native modules for camera, AR, sound, NFC and health data |
| Web | Next.js, React Three Fiber |
| Game API | TypeScript modular monolith; game rules as a shared pure package |
| Workers | Proof workers (model router, circuit breakers), media workers (ffmpeg) |
| Realtime | WebSocket gateway fed by the outbox |
| Data | Managed Postgres, Redis, encrypted object storage |

<details>
<summary><b>C4 views</b>: context, containers and the game API's components</summary>

![RIFT in context](docs/architecture/img/context.png)

![RIFT containers](docs/architecture/img/containers.png)

![Game API components](docs/architecture/img/api-components.png)

Generated from [`docs/architecture/architecture.yaml`](docs/architecture/architecture.yaml); the Mermaid versions and every element's description are in [`docs/architecture/README.md`](docs/architecture/README.md).

</details>

## Develop

```sh
npm install
npm test
```

Every PR from this repo gets a web preview: [`cloudflare-pages.yml`](.github/workflows/cloudflare-pages.yml) exports `apps/mobile` for the web, deploys it to Cloudflare Pages (`main` to production, PRs to preview URLs) and comments the link. It is the web build, not a native one. [`preview.yml`](.github/workflows/preview.yml) also builds an installable Android APK with EAS and comments the link; it needs the `EXPO_TOKEN` and `EAS_PROJECT_ID` repository secrets (never committed) and skips cleanly without them. [`api-preview.yml`](.github/workflows/api-preview.yml) deploys a per-PR Fly.io API when the `ENABLE_API_PREVIEWS` variable is `true` or the PR has the `preview:api` label. The APK and web preview use the shared staging API (`https://rift-staging-api.fly.dev`, set in `apps/mobile/eas.json`; the web build honours the `STAGING_API_URL` variable).

[`BRIEF.md`](BRIEF.md) is the build brief, [`AGENTS.md`](AGENTS.md) the working agreement, [`DESIGN.md`](DESIGN.md) the design source and [`docs/decisions.md`](docs/decisions.md) the decision log.
