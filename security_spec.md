# Security Specification — Quiz Tournament Buzzer (No-Login Event Mode)

## 1. Data Invariants
1. **Default Deny**: All unmapped paths are denied by the global safety net.
2. **No Login Friction**: Participants and organizers access the tournament directly without login; identity is tracked via device-local IDs matching `^[a-zA-Z0-9_-]+$`.
3. **Strict Schema Enforcement**: Every write must match `hasAll`/`hasOnly`, type checks, string size caps (`displayName <= 30`), numeric bounds, and `request.time` server timestamps.
4. **Fair Buzz Integrity**: A participant can create at most one buzz per round (`buzzId == string(roundId) + '_' + uid`), only when `tournament.status == 'open'`, matching `tournament.roundId`, with `serverCreatedAt == request.time`, and `clientPressedAtMs` bounded near `request.time` and `>= roundStartedAtMs - 5000`.
5. **Immutable Audit Fields**: `uid`, `tournamentId`, `joinedAt`, `createdAt`, `hostUid`, and `buzz` entries (`allow update: if false`) cannot be altered.
