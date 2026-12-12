/**
 * Firestore Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 * Designed for @firebase/rules-unit-testing against firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
}

export const dirtyDozenPayloads: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated buzz write',
    collectionPath: 'tournaments/main/buzzes/1_anon',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: null,
    payload: { uid: 'anon', tournamentId: 'main', roundId: 1, playerName: 'Anon', clientPressedAtMs: 1000 },
  },
  {
    id: 2,
    name: 'Unverified email player registration',
    collectionPath: 'tournaments/main/players/u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: false },
    payload: { uid: 'u1', tournamentId: 'main', displayName: 'Player1', score: 0 },
  },
  {
    id: 3,
    name: 'Self-score inflation on create',
    collectionPath: 'tournaments/main/players/u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { uid: 'u1', tournamentId: 'main', displayName: 'Player1', score: 100 },
  },
  {
    id: 4,
    name: 'Self-score tampering on update',
    collectionPath: 'tournaments/main/players/u1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { score: 50 },
  },
  {
    id: 5,
    name: 'Identity spoofing on player create',
    collectionPath: 'tournaments/main/players/u2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { uid: 'u2', tournamentId: 'main', displayName: 'Spoofer', score: 0 },
  },
  {
    id: 6,
    name: 'Shadow field injection on player create',
    collectionPath: 'tournaments/main/players/u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { uid: 'u1', tournamentId: 'main', displayName: 'Player1', score: 0, isAdmin: true },
  },
  {
    id: 7,
    name: 'Timestamp backdating cheat on buzz',
    collectionPath: 'tournaments/main/buzzes/1_u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { uid: 'u1', tournamentId: 'main', roundId: 1, playerName: 'Cheater', clientPressedAtMs: 0 },
  },
  {
    id: 8,
    name: 'Buzz while tournament is paused/judged',
    collectionPath: 'tournaments/main/buzzes/1_u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { uid: 'u1', tournamentId: 'main', roundId: 1, playerName: 'Late', clientPressedAtMs: Date.now() },
  },
  {
    id: 9,
    name: 'Non-deterministic buzz ID bypass',
    collectionPath: 'tournaments/main/buzzes/custom_id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { uid: 'u1', tournamentId: 'main', roundId: 1, playerName: 'Player1', clientPressedAtMs: Date.now() },
  },
  {
    id: 10,
    name: 'Non-host tournament state modification',
    collectionPath: 'tournaments/main',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { roundId: 99, status: 'open' },
  },
  {
    id: 11,
    name: 'Oversized displayName poisoning',
    collectionPath: 'tournaments/main/players/u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { uid: 'u1', tournamentId: 'main', displayName: 'A'.repeat(200), score: 0 },
  },
  {
    id: 12,
    name: 'Unauthorized blanket list of tournaments',
    collectionPath: 'tournaments',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
  },
];
