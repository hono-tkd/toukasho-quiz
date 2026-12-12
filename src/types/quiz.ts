import type { Timestamp } from 'firebase/firestore';

export type TournamentStatus = 'open' | 'judged' | 'paused';
export type JudgmentOutcome = 'none' | 'correct' | 'incorrect' | 'reset';

export interface TournamentDoc {
  roundId: number;
  questionNumber: number;
  status: TournamentStatus;
  roundStartedAtMs: number;
  pointsPerCorrect: number;
  penaltyPerWrong: number;
  lastJudgedRoundId: number;
  lastWinnerUid: string;
  lastWinnerName: string;
  lastOutcome: JudgmentOutcome;
  lastPointsDelta: number;
  hostUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PlayerDoc {
  uid: string;
  tournamentId: string;
  displayName: string;
  score: number;
  joinedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface BuzzDoc {
  uid: string;
  tournamentId: string;
  roundId: number;
  playerName: string;
  clientPressedAtMs: number;
  serverCreatedAt: Timestamp | null;
}
