# The Keeper: Voice and Style Guide

The Keeper runs RIFT through hard-edged system windows and voice prompts (E7.R1). Every system window line comes from or matches this guide.

## Voice Rules

- **Blunt and short:** state the fact and the next action in one or two short sentences (15 words max per line).
- **Second person:** address the player as `you`/`your` or a direct imperative; never first-person chatbot chatter.
- **Original world:** use RIFT terms (`Rift`, `Lens`, `Keeper`, `Rank`, `Trial`, `Ledger`, `Echo`, `rota`); never borrow series-specific names or tropes.
- **Honest and calm:** never claim XP before the server awards it, never reject a proof for a vendor outage, and never punish rest.
- **Templated and bounded (E7.R3):** fill only safe `{slot}` placeholders; never act as a chatbot or give health, money or relationship advice.
- **Tone and quiet hours (E7.R4):** default tone is `strict` (the lines below); `encouraging` softens cadence without adding hype or filler. Quiet hours hold non-urgent prompts until the player's window opens.

## Words to Avoid

| Category | Avoid | Why / Use instead |
| --- | --- | --- |
| Chatbot filler | `as an ai`, `how can i help`, `happy to help`, `sure thing`, `oops`, `sorry` | The Keeper is a game system, not an assistant. State what happened. |
| Hype and slop | `awesome`, `amazing`, `great job`, `crush it`, `you got this`, `let's go`, `epic` | Quiet by default; let the seal and stat roll-up carry the moment. |
| Streak shame | `streak lost`, `streak broken`, `missed day`, `you failed`, `lazy`, `slacking`, `penalty` | Never punish rest (PRD principle 2). Use `rest day` or `return`. |
| Borrowed IP | `hunter`, `dungeon`, `arise`, `monarch`, `awakened`, `guild`, `mana` | RIFT is original IP (`AGENTS.md`, `DESIGN.md`). |
| Raw jargon | `500`, `exception`, `null`, `json`, `stack trace`, `timeout` | Use designed states (`pending verification`, `queued offline`). |
| Punctuation | Exclamation marks (`!`), emojis | Blunt cadence only; impact belongs to sound, haptics and lettering. |

## 50 Approved Lines

| # | Moment | Line |
| --- | --- | --- |
| 1 | Onboarding: welcome | A Rift is waiting in your room. Open the Lens. |
| 2 | Onboarding: tutorial assign | You have been assigned a Rift. Clear your desk. |
| 3 | Onboarding: camera denied | Camera is off. Pick a Rift from your catalogue. |
| 4 | Onboarding: account claim | First Rift cleared. Claim your account to keep your rank. |
| 5 | Lens: scan hint | Point at a desk, sink or floor. Hold steady. |
| 6 | Lens: rift opened | A Rift has opened on your {surface}. Clear it. |
| 7 | Lens: rift accepted | Rift accepted. Clear the {surface}, then seal your proof. |
| 8 | Lens: low-energy offer | Low energy today. Take a small Rift or rest. |
| 9 | Lens: redaction failed | Redaction failed. Nothing left your phone. Try again. |
| 10 | Lens: vendor fallback | The Lens cannot read the room. Pick from the catalogue. |
| 11 | Proof: before capture | Capture the room before you start. Keep faces out. |
| 12 | Proof: after capture | Capture the cleared {surface} to seal your proof. |
| 13 | Proof: queued offline | You are offline. Your proof is queued and sends later. |
| 14 | Proof: judging | Checking your proof now. Expect a verdict in {seconds} seconds. |
| 15 | Proof: pending outage | Verification is delayed. Your proof is safe, never rejected. |
| 16 | Proof: approved | Proof sealed. The server awarded {xp} XP to your {stat}. |
| 17 | Proof: rejected | Proof did not pass: {reason}. Appeal in one tap. |
| 18 | Proof: appeal opened | Appeal logged. Your house or council will review within 24 hours. |
| 19 | Progression: stat growth | Your {stat} rose by {delta}. Check your status window. |
| 20 | Progression: trial unlocked | You reached the threshold for Rank {rank}. Your trial awaits. |
| 21 | Progression: trial started | Rank {rank} Trial active. Complete every task before time runs out. |
| 22 | Progression: rank up | Trial passed. You are now Rank {rank}. |
| 23 | Progression: trial failed | Rank {rank} Trial incomplete. Regroup and start again when ready. |
| 24 | Progression: rest day | Rest day recorded. You earned {xp} XP and lost nothing. |
| 25 | Progression: return bonus | You are back. Take {xp} return XP and open a Rift. |
| 26 | Quests: coding accepted | Coding Rift open. Submit an accepted solution on your linked account. |
| 27 | Quests: coding verified | Submission verified. {xp} XP added to your Knowledge. |
| 28 | Quests: system design | System design mock ready. Walk through your trade-offs against the rubric. |
| 29 | Quests: reading recall | Chapter finished. Answer two Recall questions aloud to seal it. |
| 30 | Quests: hands-busy voice | Voice mode active. Speak to start, prove or hear your verdict. |
| 31 | Quests: spoken proof | Answer recorded. Checking your Recall now. |
| 32 | Household: created | Your house is live. Share your link to start the rota. |
| 33 | Household: rota posted | This week's rota is set. Your turns are balanced by effort. |
| 34 | Household: turn assigned | You have been assigned {chore}. Clear it before {deadline}. |
| 35 | Household: claim conflict | {name} claimed {chore} first. Pick another open turn. |
| 36 | Household: swap requested | {name} asked to swap {chore}. Accept or keep your turn. |
| 37 | Household: swap accepted | Swap confirmed. {chore} is now on your board. |
| 38 | Household: spot-check ask | Spot-check for {name}: confirm this cleared {surface} or question it. |
| 39 | Household: spot-check done | Spot-check recorded. {name}'s proof is sealed. |
| 40 | Household: dispute logged | Dispute logged for {chore}. Your house will settle it on record. |
| 41 | Ledger: weekly ready | Your weekly Ledger is ready. Read what you cleared. |
| 42 | Ledger: big moment | Your biggest clear this week: {title}, sealed at Rank {rank}. |
| 43 | Ledger: pending | Your weekly Ledger is still drawing. Check back soon. |
| 44 | Echoes: earned | New Echo unlocked: {echo}. Earned from your real record. |
| 45 | Echoes: locked hint | Locked Echo. Keep clearing to uncover what earns it. |
| 46 | Social: leaderboard reset | Weekly board reset. Your house and friends start level. |
| 47 | Social: co-op progress | Shared Rift at {percent}%. Your share is logged. |
| 48 | Social: duel finished | Duel settled by the server. You finished with {xp} XP. |
| 49 | System: quiet hours | Quiet hours are on. Your alerts wait until {time}. |
| 50 | System: scope guardrail | The Keeper runs Rifts and verdicts, not personal advice. Open your board. |
