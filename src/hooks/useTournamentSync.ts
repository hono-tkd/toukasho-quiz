import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { syncServerClock } from '../lib/clockSync';
import {
  db,
  getOrCreateClientId,
  handleFirestoreError,
  OperationType,
  TOURNAMENT_ID,
} from '../lib/firebase';
import { ensureTournamentExists, sortBuzzesFairly } from '../lib/quizService';
import { getVolumePercent, setVolumePercent } from '../lib/sound';
import type { BuzzDoc, PlayerDoc, TournamentDoc } from '../types/quiz';

interface UseTournamentSyncOptions {
  subscribeAllPlayers?: boolean;
  subscribeMyPlayer?: boolean;
}

export function useTournamentSync(options: UseTournamentSyncOptions = {}) {
  const { subscribeAllPlayers = false, subscribeMyPlayer = false } = options;

  const [clientId] = useState<string>(() => getOrCreateClientId());
  const [volumePct, setVolumePctState] = useState<number>(() => getVolumePercent());
  const [tournament, setTournament] = useState<TournamentDoc | null>(null);
  const [myPlayer, setMyPlayer] = useState<PlayerDoc | null>(null);
  const [playerLoaded, setPlayerLoaded] = useState<boolean>(false);
  const [allPlayers, setAllPlayers] = useState<PlayerDoc[]>([]);
  const [roundBuzzes, setRoundBuzzes] = useState<BuzzDoc[]>([]);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const handleChangeVolume = (next: number) => {
    const saved = setVolumePercent(next);
    setVolumePctState(saved);
  };

  const captureSnapshotError = (
    error: unknown,
    operationType: OperationType,
    path: string | null,
  ) => {
    try {
      handleFirestoreError(error, operationType, path);
    } catch (wrapped) {
      setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      await syncServerClock();
      if (active) {
        try {
          await ensureTournamentExists(clientId);
        } catch (err) {
          if (active) {
            setFatalError(err instanceof Error ? err : new Error(String(err)));
          }
        }
      }
    })();

    const interval = setInterval(() => {
      void syncServerClock();
    }, 60_000);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        void syncServerClock();
      }
    };
    const onOnline = () => {
      void syncServerClock();
    };
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('online', onOnline);
    };
  }, [clientId]);

  useEffect(() => {
    const path = `tournaments/${TOURNAMENT_ID}`;
    const ref = doc(db, 'tournaments', TOURNAMENT_ID);
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setTournament(snap.data() as TournamentDoc);
        } else {
          setTournament(null);
        }
      },
      (error) => {
        captureSnapshotError(error, OperationType.GET, path);
      },
    );

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!subscribeMyPlayer) return;
    const path = `tournaments/${TOURNAMENT_ID}/players/${clientId}`;
    const ref = doc(db, 'tournaments', TOURNAMENT_ID, 'players', clientId);
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        setPlayerLoaded(true);
        if (snap.exists()) {
          setMyPlayer(snap.data() as PlayerDoc);
        } else {
          setMyPlayer(null);
        }
      },
      (error) => {
        captureSnapshotError(error, OperationType.GET, path);
      },
    );

    return unsubscribe;
  }, [clientId, subscribeMyPlayer]);

  useEffect(() => {
    if (!subscribeAllPlayers) {
      setAllPlayers([]);
      return;
    }

    const path = `tournaments/${TOURNAMENT_ID}/players`;
    const q = query(
      collection(db, 'tournaments', TOURNAMENT_ID, 'players'),
      where('tournamentId', '==', TOURNAMENT_ID),
      limit(200),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: PlayerDoc[] = [];
        snapshot.forEach((d) => {
          list.push(d.data() as PlayerDoc);
        });
        setAllPlayers(list);
      },
      (error) => {
        captureSnapshotError(error, OperationType.LIST, path);
      },
    );

    return unsubscribe;
  }, [subscribeAllPlayers]);

  const currentRoundId = tournament?.roundId ?? null;
  useEffect(() => {
    setRoundBuzzes([]);
    if (currentRoundId === null) {
      return;
    }

    const path = `tournaments/${TOURNAMENT_ID}/rounds/${currentRoundId}/buzzes`;
    const q = query(
      collection(db, 'tournaments', TOURNAMENT_ID, 'rounds', String(currentRoundId), 'buzzes'),
      where('tournamentId', '==', TOURNAMENT_ID),
      limit(50),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: BuzzDoc[] = [];
        snapshot.forEach((d) => {
          list.push(d.data() as BuzzDoc);
        });
        setRoundBuzzes(list);
      },
      (error) => {
        captureSnapshotError(error, OperationType.LIST, path);
      },
    );

    return unsubscribe;
  }, [currentRoundId]);

  const activeRoundBuzzes =
    currentRoundId === null
      ? []
      : roundBuzzes.filter((b) => b.roundId === currentRoundId);
  const sortedBuzzes = sortBuzzesFairly(activeRoundBuzzes);

  return {
    clientId,
    volumePct,
    onChangeVolume: handleChangeVolume,
    tournament,
    myPlayer,
    playerLoaded,
    allPlayers,
    sortedBuzzes,
  };
}
