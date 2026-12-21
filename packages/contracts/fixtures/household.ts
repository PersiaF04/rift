import { HouseholdSchema, PlayerSchema, QuestSchema, RotaWeekSchema } from "../src/index.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const names = ["Ava", "Ben", "Cleo", "Dev", "Esi"];
const ranks = ["E", "D", "C", "E", "B"] as const;

export const players = names.map((displayName, i) =>
  PlayerSchema.parse({ id: uuid(i + 1), displayName, rank: ranks[i], xp: i * 120, createdAt: "2026-12-01T09:00:00Z" }),
);

export const household = HouseholdSchema.parse({
  id: uuid(100),
  name: "Flat 4",
  members: players.map((p, i) => ({ playerId: p.id, role: i === 0 ? "owner" : "member" })),
});

export const quests = [
  QuestSchema.parse({ id: uuid(201), title: "Clear the desk", taskType: "tidy-surface", room: "study", effort: 2, verification: "camera" }),
  QuestSchema.parse({ id: uuid(202), title: "Take out the bins", taskType: "bins", room: "kitchen", effort: 3, verification: "housemate" }),
];

/** Weekly rota: every day has a slot; the first days are claimed or done, the rest open. */
export const rotaWeek = RotaWeekSchema.parse({
  id: uuid(300),
  householdId: household.id,
  weekStart: "2026-12-07",
  slots: ["07", "08", "09", "10", "11", "12", "13"].map((d, i) => {
    const base = { questId: quests[i % 2]!.id, day: `2026-12-${d}`, effort: quests[i % 2]!.effort, spotCheck: i === 1 };
    const assigneeId = players[i % 5]!.id;
    if (i === 0) return { status: "done", assigneeId, completedAt: "2026-12-07T18:00:00Z", ...base };
    if (i < 4) return { status: "claimed", assigneeId, ...base };
    return { status: "open", ...base };
  }),
});
