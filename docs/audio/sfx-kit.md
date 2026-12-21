# RIFT System Interface Sound Kit

Original procedural SFX for the Manhwa System UI — synthesised in-repo from layered oscillators, shaped noise, ADSR envelopes, and a light digital chamber tail.

Regenerate all cues:

```sh
node scripts/audio/make-sfx.mjs
```

| Cue | Files (`apps/mobile/assets/sfx/`) | Design intent |
| --- | --- | --- |
| `system-open` | `system-open.wav`, `system-open.m4a` | Crisp digital two-note chime + soft high-passed air whoosh as a system window locks in. |
| `notice-alert` | `notice-alert.wav`, `notice-alert.m4a` | Clean two-tone ping for Keeper alerts and notices. |
| `quest-accepted` | `quest-accepted.wav`, `quest-accepted.m4a` | Decisive lock-in transient + rising harmonic chime when accepting a Rift. |
| `proof-accepted` | `proof-accepted.wav`, `proof-accepted.m4a` | Bright three-step major confirm with upper shimmer on proof approval. |
| `proof-rejected` | `proof-rejected.wav`, `proof-rejected.m4a` | Low muted descending saw + sub buzz; firm without being harsh. |
| `rift-open` | `rift-open.wav`, `rift-open.m4a` | Deep rising saw/sine swell + airy high-frequency shimmer for Rift opening. |
| `rank-up` | `rank-up.wav`, `rank-up.m4a` | Hero sound: rising four-note arpeggio landing on a sub-bass impact + resonant chord. |
| `stat-up` | `stat-up.wav`, `stat-up.m4a` | Rapid tick-tick mechanical pips resolving into a bright upper chime. |
| `button-tap` | `button-tap.wav`, `button-tap.m4a` | Tiny crisp micro-click for primary button presses. |
