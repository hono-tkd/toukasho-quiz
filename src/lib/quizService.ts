import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getSyncedNowMs } from './clockSync';
import {
  db,
  handleFirestoreError,
  ID_PATTERN,
  MAX_DISPLAY_NAME_LENGTH,
  OperationType,
  TOURNAMENT_ID,
} from './firebase';
import type { BuzzDoc, PlayerDoc, TournamentStatus } from '../types/quiz';

export function sanitizeDisplayName(raw: string): string {
  return raw.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
}

export function sortBuzzesFairly(buzzes: BuzzDoc[]): BuzzDoc[] {
  return [...buzzes].sort((a, b) => {
    if (a.clientPressedAtMs !== b.clientPressedAtMs) {
      return a.clientPressedAtMs - b.clientPressedAtMs;
    }
    const aServer = a.serverCreatedAt ? a.serverCreatedAt.toMillis() : Number.MAX_SAFE_INTEGER;
    const bServer = b.serverCreatedAt ? b.serverCreatedAt.toMillis() : Number.MAX_SAFE_INTEGER;
    if (aServer !== bServer) {
      return aServer - bServer;
    }
    return a.uid.localeCompare(b.uid);
  });
}

export async function ensureTournamentExists(clientId: string): Promise<void> {
  if (!ID_PATTERN.test(clientId)) return;
  const path = `tournaments/${TOURNAMENT_ID}`;
  const ref = doc(db, 'tournaments', TOURNAMENT_ID);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          roundId: 1,
          questionNumber: 0,
          status: 'open',
          roundStartedAtMs: getSyncedNowMs(),
          pointsPerCorrect: 1,
          penaltyPerWrong: 0,
          lastJudgedRoundId: 0,
          lastWinnerUid: '',
          lastWinnerName: '',
          lastOutcome: 'none',
          lastPointsDelta: 0,
          hostUid: clientId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = snap.data();
        if (data.questionNumber === undefined || data.penaltyPerWrong === undefined) {
          tx.update(ref, {
            questionNumber: typeof data.questionNumber === 'number' ? data.questionNumber : 0,
            penaltyPerWrong: typeof data.penaltyPerWrong === 'number' ? data.penaltyPerWrong : 0,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    try {
      const check = await getDoc(ref);
      if (check.exists()) return;
    } catch {
      // fall through
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerOrUpdatePlayerName(
  clientId: string,
  rawName: string,
): Promise<string> {
  const displayName = sanitizeDisplayName(rawName);
  if (!displayName) {
    throw new Error('お名前を入力してください');
  }
  if (!ID_PATTERN.test(clientId)) {
    throw new Error('無効な端末IDです');
  }

  await ensureTournamentExists(clientId);

  const path = `tournaments/${TOURNAMENT_ID}/players/${clientId}`;
  const ref = doc(db, 'tournaments', TOURNAMENT_ID, 'players', clientId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: clientId,
        tournamentId: TOURNAMENT_ID,
        displayName,
        score: 0,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return displayName;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitBuzz(params: {
  uid: string;
  playerName: string;
  roundId: number;
  pressedAtMs: number;
}): Promise<'accepted' | 'closed' | 'error'> {
  const { uid, playerName, roundId, pressedAtMs } = params;
  const safeName = sanitizeDisplayName(playerName);
  if (!safeName || !ID_PATTERN.test(uid)) return 'error';

  const path = `tournaments/${TOURNAMENT_ID}/rounds/${roundId}/buzzes/${uid}`;
  const ref = doc(db, 'tournaments', TOURNAMENT_ID, 'rounds', String(roundId), 'buzzes', uid);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await setDoc(ref, {
        uid,
        tournamentId: TOURNAMENT_ID,
        roundId,
        playerName: safeName,
        clientPressedAtMs: Math.round(pressedAtMs),
        serverCreatedAt: serverTimestamp(),
      });
      return 'accepted';
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('already-exists') || msg.includes('ALREADY_EXISTS')) {
        return 'accepted';
      }
      if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
        try {
          const tSnap = await getDoc(doc(db, 'tournaments', TOURNAMENT_ID));
          const tData = tSnap.data();
          if (!tData || tData.roundId !== roundId || tData.status !== 'open') {
            return 'closed';
          }
        } catch {
          // fall through to retry / error handler
        }
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  return 'error';
}

export async function judgeAndResetRound(params: {
  currentRoundId: number;
  currentQuestionNumber: number;
  winnerUid: string;
  winnerName: string;
  winnerCurrentScore: number;
  isCorrect: boolean;
  pointsDelta: number;
  playerExists: boolean;
}): Promise<void> {
  const {
    currentRoundId,
    currentQuestionNumber,
    winnerUid,
    winnerName,
    winnerCurrentScore,
    isCorrect,
    pointsDelta,
    playerExists,
  } = params;
  const path = `tournaments/${TOURNAMENT_ID}`;

  try {
    const batch = writeBatch(db);
    let actualDelta = 0;

    if (winnerUid && playerExists) {
      const baseScore = Math.max(0, winnerCurrentScore);
      const nextScore = Math.max(0, baseScore + pointsDelta);
      actualDelta = nextScore - baseScore;

      if (nextScore !== winnerCurrentScore) {
        const playerRef = doc(db, 'tournaments', TOURNAMENT_ID, 'players', winnerUid);
        batch.update(playerRef, {
          score: nextScore,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const tournamentRef = doc(db, 'tournaments', TOURNAMENT_ID);
    batch.update(tournamentRef, {
      roundId: currentRoundId + 1,
      questionNumber: currentQuestionNumber + 1,
      status: 'open',
      roundStartedAtMs: getSyncedNowMs(),
      lastJudgedRoundId: currentRoundId,
      lastWinnerUid: winnerUid,
      lastWinnerName: sanitizeDisplayName(winnerName) || '',
      lastOutcome: isCorrect ? 'correct' : 'incorrect',
      lastPointsDelta: actualDelta,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetBuzzerForNextRound(
  currentRoundId: number,
  currentQuestionNumber: number,
): Promise<void> {
  const path = `tournaments/${TOURNAMENT_ID}`;
  const ref = doc(db, 'tournaments', TOURNAMENT_ID);
  try {
    await updateDoc(ref, {
      roundId: currentRoundId + 1,
      questionNumber: currentQuestionNumber + 1,
      status: 'open',
      roundStartedAtMs: getSyncedNowMs(),
      lastOutcome: 'reset',
      lastPointsDelta: 0,
      lastWinnerUid: '',
      lastWinnerName: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setTournamentStatus(status: TournamentStatus): Promise<void> {
  const path = `tournaments/${TOURNAMENT_ID}`;
  const ref = doc(db, 'tournaments', TOURNAMENT_ID);
  try {
    await updateDoc(ref, {
      status,
      ...(status === 'open' ? { roundStartedAtMs: getSyncedNowMs() } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setScoringConfig(params: {
  pointsPerCorrect?: number;
  penaltyPerWrong?: number;
}): Promise<void> {
  const path = `tournaments/${TOURNAMENT_ID}`;
  const ref = doc(db, 'tournaments', TOURNAMENT_ID);
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof params.pointsPerCorrect === 'number') {
    updates.pointsPerCorrect = Math.max(1, Math.min(100, Math.round(params.pointsPerCorrect)));
  }
  if (typeof params.penaltyPerWrong === 'number') {
    updates.penaltyPerWrong = Math.max(0, Math.min(100, Math.round(params.penaltyPerWrong)));
  }
  try {
    await updateDoc(ref, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetAllTournamentData(params: {
  currentRoundId: number;
  players: PlayerDoc[];
  clearPlayers: boolean;
}): Promise<void> {
  const { currentRoundId, players, clearPlayers } = params;
  const path = `tournaments/${TOURNAMENT_ID}`;
  try {
    const batch = writeBatch(db);

    const tournamentRef = doc(db, 'tournaments', TOURNAMENT_ID);
    batch.update(tournamentRef, {
      roundId: currentRoundId + 1,
      questionNumber: 0,
      status: 'open',
      roundStartedAtMs: getSyncedNowMs(),
      lastJudgedRoundId: 0,
      lastWinnerUid: '',
      lastWinnerName: '',
      lastOutcome: 'reset',
      lastPointsDelta: 0,
      updatedAt: serverTimestamp(),
    });

    for (const p of players.slice(0, 200)) {
      const playerRef = doc(db, 'tournaments', TOURNAMENT_ID, 'players', p.uid);
      if (clearPlayers) {
        batch.delete(playerRef);
      } else {
        batch.update(playerRef, {
          score: 0,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const buzzSnap = await getDocs(
      query(
        collection(db, 'tournaments', TOURNAMENT_ID, 'rounds', String(currentRoundId), 'buzzes'),
        where('tournamentId', '==', TOURNAMENT_ID),
        limit(100),
      ),
    );
    buzzSnap.forEach((bDoc) => {
      batch.delete(bDoc.ref);
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
