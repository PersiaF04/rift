# RIFT

<p align="center">
  <a href="https://github.com/PersiaF04/rift/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/PersiaF04/rift/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="kind: product" src="https://img.shields.io/badge/kind-product-2b6cb0">
  <img alt="Node 22" src="https://img.shields.io/badge/Node-22-339933?logo=node.js&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white">
  <img alt="React Native with Expo" src="https://img.shields.io/badge/React%20Native-Expo-000020?logo=expo&logoColor=white">
  <img alt="Postgres" src="https://img.shields.io/badge/Postgres-managed-4169e1?logo=postgresql&logoColor=white">
</p>

**A real-life progression game.** The Keeper, an AI game master, looks through your phone camera, opens quests (Rifts) where it sees neglect in your real rooms, proves the work is really done, and ranks you from E to S. Your household shares a fair chore rota the game runs for you, and your grind (coding practice, system design, books) levels you up the same way.

## At a glance

![RIFT at a glance: the player and housemates use the mobile app; the game API awards rewards with the shared rules; proof workers judge redacted proofs; the outbox feeds leaderboards and the realtime gateway](docs/architecture/overview.svg)

Hand-drawn overview generated from [`docs/architecture/architecture.yaml`](docs/architecture/architecture.yaml). Open [`overview.excalidraw`](docs/architecture/overview.excalidraw) at [excalidraw.com](https://excalidraw.com) to edit it.

## The idea

- **The Keeper and the Lens.** Point your phone at a room; the Keeper opens a Rift over what needs doing. Clear it, prove it, earn rank XP.
- **Proof you can trust.** Layered proof: before and after capture with on-device redaction, linked services, housemate confirmation and spoken Recall checks for learning. Camera proof pays full XP only for task types that pass a measured accuracy and cost gate; an appeal is always one tap away.
- **Ranks E to S** with Rank Trials, system windows and level-up ceremonies (manhwa-style system UI as the lead art direction, original world and look).
- **Households.** A weekly rota that rotates fairly by effort, with anti-cheat and spot-checks, so nobody carries the house alone.
- **The grind, gamified.** Coding practice, system design mocks and books, proven through Recall.
- **The weekly Ledger.** Your real week drawn as a vertical-scroll webtoon, narrated by the Keeper.

The full concept, the tech stack and the judge panel's verdict: the RIFT concept doc (private Claude Doc). The build brief for agents: [`BRIEF.md`](BRIEF.md). Decisions: [`docs/decisions.md`](docs/decisions.md). Design: [`DESIGN.md`](DESIGN.md).

## Demo

The first playable is one complete loop: the Keeper opens a Rift from what the camera sees, the player clears it, the proof is judged, the rank XP lands with a system window, the household rota runs itself, and a player can subscribe. Screenshots and the walkthrough video land here as it is built.

## Architecture

The detailed C4 views (context, containers, the game API's components and the proof flow) are in [`docs/architecture/README.md`](docs/architecture/README.md), generated from the same model.

| Part | Stack |
| --- | --- |
| Mobile app | React Native, Expo, TypeScript, native modules for camera, AR, sound, NFC and health data |
| Web | Next.js, React Three Fiber |
| Game API | TypeScript modular monolith; game rules as a shared pure package |
| Workers | Proof workers (model router with circuit breakers), media workers (ffmpeg) |
| Realtime | WebSocket gateway fed by the outbox |
| Data | Managed Postgres, Redis, encrypted object storage |

## Develop

```sh
npm install
npm test
```

Working agreement for agents and people: [`AGENTS.md`](AGENTS.md).
