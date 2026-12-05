# DESIGN.md

The design source of truth for RIFT. Steps 1–4 of the web-design workflow live here; the chosen direction and its tokens are filled in after Persia picks.

## Brief

- **What it is:** a real-life progression game (category noun: *game*), on the phone first.
- **Who and when:** a player at home or at their desk, a few minutes at a time, often hands busy (cleaning).
- **The one action:** clear the Rift in front of you.
- **First-screen proof:** the first Rift opens on the player's own desk or room through the Lens within a minute of install.
- **Real material:** the player's real rooms, chores, rota and progress; never placeholder art where real material exists.
- **Anti-references:** Bloom (`PersiaF04/bloom-focus` DESIGN.md: its cosy game HUD, ground, accent, display face and layout signature must all change); generic habit-tracker dashboards with points on top.

## Direction (to be picked)

Three directions rendered from real material and compared; Persia picks one:

1. **Manhwa system (lead candidate).** Hard-edged system windows that snap in, a blunt "you have been assigned" voice, level-up ceremonies with a beat, a stat roll-up and a sting, impact lettering paired with real sound, comic-panel framing with speed lines for big moments. Borrow these properties; never copy a series' window style, colours, fonts, sounds or names.
2. **Ink and gold manuscript.** The Lens reveals a hand-inked layer of the real world: gold linework and glyphs drawn onto surfaces.
3. **Cartographer's survey.** The home as a map being charted: contour lines, survey marks, territory as Rifts are cleared.

## Signature moments

Each gets its own motion, sound and haptics, specified frame by frame, tested on real phones, with a reduced-motion version: the Rift opening over a real surface; the seal when a task is proven; the rank-up ceremony; the Reality Diff. Everything else stays quiet.

## The weekly Ledger

Whichever direction wins, the weekly recap is a vertical-scroll webtoon of the player's real week: real chores and wins as panels, narrated by the Keeper, impact lettering on the big moments.

## Usability and accessibility gates

One primary action per screen; first run teaches by playing; designed empty, loading and error states; the 10-second test on cold screenshots by a fresh reviewer; persona agents through the main flows; native control conventions (Apple HIG, Material) while the art direction stays RIFT's own. Full screen-reader labels, Dynamic Type, colour never the only signal, voice-first Keeper play.

## Tokens

To be derived from the chosen direction (type roles and scale, OKLCH colour roles with contrast checked, 4px spacing, radii, motion durations and easings).

Until the pick, `apps/mobile/src/theme/tokens.ts` holds neutral placeholder values (greys, system type) under the final role names, so the real tokens replace values without touching components.

## Requirements implemented

Filled in at the end of each design pass, each line ticked against the running app.

## Exceptions

None yet.
