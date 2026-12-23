import { buildShareUrl, progressPercent, STAT_ORDER } from "../domain/state.ts";
import type { DomainProfile } from "../domain/types.ts";
import { ShareButton } from "./ShareButton.tsx";

export function DomainView({ profile, origin = "https://rift.game" }: { profile: DomainProfile; origin?: string }) {
  const label = profile.kind === "player" ? profile.displayName : profile.name;
  const shareUrl = buildShareUrl(origin, profile.kind, profile.slug);

  return (
    <div className="stack">
      <header className="panel stack-sm">
        <div className="row">
          <div>
            <p className="muted">{profile.kind === "player" ? "Player Domain" : "Household Domain"}</p>
            <h1>{label}</h1>
          </div>
          {profile.kind === "player"
            ? <span className="badge" aria-label={`Rank ${profile.rank}`}>Rank {profile.rank}</span>
            : <span className="badge">{profile.weekLabel}</span>}
        </div>
        {profile.kind === "player" ? (
          <div className="stack-sm">
            <p className="muted">{profile.totalXp} XP · {profile.xpToNextRank} XP to next rank</p>
            <div className="bar" role="progressbar" aria-label="Rank XP progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent(profile.totalXp, profile.xpToNextRank)}>
              <div className="bar-fill" style={{ width: `${progressPercent(profile.totalXp, profile.xpToNextRank)}%` }} />
            </div>
          </div>
        ) : <p className="muted">{profile.fairnessNote}</p>}
        <ShareButton url={shareUrl} label={label} />
      </header>

      {profile.kind === "player" ? (
        <section className="panel stack-sm" aria-label="Stats">
          <h2>Stats</h2>
          <ul className="list">
            {STAT_ORDER.map((stat) => (
              <li key={stat} className="stack-sm">
                <div className="row"><span>{stat.charAt(0).toUpperCase() + stat.slice(1)}</span><span>{profile.stats[stat]} / 10</span></div>
                <div className="bar" aria-hidden="true"><div className="bar-fill" style={{ width: `${Math.min(100, profile.stats[stat] * 10)}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="panel stack-sm" aria-label="Household roster">
          <h2>Housemates</h2>
          <ul className="list">
            {profile.members.map((m) => (
              <li key={m.id} className="list-row">
                <span><strong>{m.name}</strong> · Rank {m.rank}</span>
                <span className="muted">{m.clearsThisWeek} clears · effort {m.weekEffort}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel stack-sm" aria-label="Recent cleared Rifts">
        <h2>Recent clears</h2>
        <ul className="list">
          {profile.recentClears.map((c) => (
            <li key={c.id} className="list-row"><span>{c.title}</span><span className="muted">+{c.xpAwarded} XP</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
