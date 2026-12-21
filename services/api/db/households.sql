-- Households: roles, single-household invites and leaving (E6.R1).
-- Isolation: leave/setRole use SERIALIZABLE or SELECT ... FOR UPDATE on household_members(household_id).
CREATE TABLE IF NOT EXISTS household_members (
  household_id text NOT NULL,
  player_id    text NOT NULL,
  role         text NOT NULL CHECK (role IN ('lead', 'member')),
  PRIMARY KEY (household_id, player_id)
);

CREATE TABLE IF NOT EXISTS household_invites (
  token        text PRIMARY KEY,
  household_id text NOT NULL,
  created_by   text NOT NULL,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz
);
-- joinByInvite: SELECT ... FOR UPDATE on household_invites(token), verify not revoked/expired, INSERT member.
-- leave: after verifying lead count > 1 (or role = 'member'), DELETE member and
-- UPDATE rota_turns SET assignee_id = NULL WHERE household_id = $1 AND assignee_id = $2 AND status = 'open';
