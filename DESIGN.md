# DESIGN.md

The design source of truth for RIFT. Steps 1–4 of the web-design workflow live here; the chosen direction and its tokens are filled in after Persia picks.

## Brief

- **What it is:** a real-life progression game (category noun: *game*), on the phone first.
- **Who and when:** a player at home or at their desk, a few minutes at a time, often hands busy (cleaning).
- **The one action:** clear the Rift in front of you.
- **First-screen proof:** the first Rift opens on the player's own desk or room through the Lens within a minute of install.
- **Real material:** the player's real rooms, chores, rota and progress; never placeholder art where real material exists.
- **Anti-references:** Bloom (`PersiaF04/bloom-focus` DESIGN.md: its cosy game HUD, ground, accent, display face and layout signature must all change); generic habit-tracker dashboards with points on top.

## Direction (picked: Manhwa System)

Persia picked **Manhwa System** (#11): a hard-edged game-system interface laid over real life.

- **Surface grammar:** deep obsidian field (`#090C10`), slate-ink panels (`#111722`), glowing hairline borders (`1px`, phosphor cyan `#38E8FF` / `#4EA8BA`), crisp title-bar strips, small corners (`2–6px`, no pill blobs, no glassmorphism, no emoji icons).
- **Voice and hero marks:** blunt second-person Keeper alerts (`[ SYSTEM ]`, `You have been assigned`), rank letters **E–S** as the hero mark (distinct hue + border weight so colour is never the only signal), tabular stat readouts.
- **Originality rule:** RIFT's world, window chrome, palette, type, audio and copy are 100% original. Never copy or name any external series.

## Signature moments

Each gets its own motion, sound and haptics, tested on phones, with a reduced-motion cross-fade and zero layout shift:

- **Rift opening:** surface lock → hairline seam → `[ RIFT OPENED ]` system alert snap-in (`110ms` enter).
- **Proof seal:** stamp impact → `+XP` readout → settle.
- **Rank-up ceremony:** beat → hero `RankMark` reveal → tabular stat roll-up → closing sting.
- **Reality Diff:** before/after reveal over the cleared surface. Everything else stays quiet.

## The weekly Ledger

The weekly recap is a vertical-scroll webtoon of the player's real week: real chores and wins as panels, narrated by the Keeper, impact lettering on the big moments.

## Usability and accessibility gates

One primary action per screen; first run teaches by playing; designed empty, loading and error states; the 10-second test on cold screenshots; full screen-reader labels, Dynamic Type (uncapped), colour never the only signal, voice-first Keeper play, centred phone-width web shell (`max 430px`) on wide screens.

## Tokens

Source of truth: `apps/mobile/src/theme/tokens.ts` (dark field is the primary scheme; light scheme kept WCAG AA compliant).

- **Typography (2 faces, 5 sizes, min 13px, body 16px):** Display `Chakra Petch` (`display` 28/34, `title` 20/26); Text `IBM Plex Sans` (`body` 16/24, `label` 14/20, `caption` 13/18) with tabular numerals for stats.
- **Colour roles (dark primary):** `ground` `#090C10` (OKLCH 0.15 0.01 250), `surface` `#111722` (OKLCH 0.20 0.02 250), `border` `#4EA8BA` (OKLCH 0.69 0.09 205), `text` `#EEF6FA`, `textMuted` `#96B0BF`, accent `action` `#38E8FF` (OKLCH 0.86 0.15 200), `onAction` `#061318`, `danger` `#FF7A8A`, `focus` `#38E8FF`.
- **Rank colours (E–S, all ≥7:1 on `surface`):** E `#9BA8B4`, D `#5CE1A6`, C `#38E8FF`, B `#9BA6FF`, A `#FFA347`, S `#FFD452`.
- **Spacing & radii:** 4/8px grid (`4, 8, 12, 16, 24, 32, 48`); radii `none: 0`, `sm: 2`, `md: 4`, `lg: 6`; borders `thin: 1`, `thick: 2`; min touch target `44pt`.
- **Motion:** `instant: 0`, `fast: 110ms`, `base: 180ms`, `slow: 300ms`; snap enter `[0.16, 1, 0.3, 1]`, exit `[0.4, 0, 1, 1]`; reduced-motion fallback `{ duration: 0, travel: 0, scale: 1 }`.
- **Sound:** original synth cues only (`apps/mobile/src/sound/catalog.ts`, CC0). Mix `master: 1`, `signature: 1`, `ui: 0.6`; cue length ≤ `80ms` (UI) and ≤ `600ms` (signature); tone gain ≤ `0.9`. System mute and the player's sound setting always win; every meaningful cue has on-screen text.
- **Haptics:** four patterns, weight rising with meaning: `tap` → `light`, `reveal` → `medium`, `impact` → `heavy`, `complete` → `success`. Every haptic in a moment uses one of these four; the reduced-motion version keeps exactly one.

## Requirements implemented

- [x] Direction picked (#11) and tokens derived into `DESIGN.md` and `apps/mobile/src/theme/tokens.ts`.
- [x] Manhwa System primitives (`SystemPanel`, `RankMark`, `StatRow`/`StatBar`, `PrimaryButton`/`GhostButton`, `SystemAlert`).
- [x] Centred phone-width web shell (`max 430px`) on dark field (`WebShell`).
- [x] Welcome onboarding restyled (`WelcomeScreen`), Rift-open alert (`RiftOpenAlert`), Rank-up ceremony (`RankUpCeremony`), and remaining screens swept.

## Exceptions

None yet.
