import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrganizerConsoleView } from './components/OrganizerConsoleView';
import { PlayerBuzzerView } from './components/PlayerBuzzerView';
import { syncServerClock } from './lib/clockSync';
import {
  db,
  getOrCreateClientId,
  handleFirestoreError,
  OperationType,
  TOURNAMENT_ID,
} from './lib/firebase';
import { ensureTournamentExists, sortBuzzesFairly } from './lib/quizService';
import { getVolumePercent, setVolumePercent } from './lib/sound';
import type { BuzzDoc, PlayerDoc, TournamentDoc } from './types/quiz';

type AppMode = 'player' | 'host';

function getInitialMode(): AppMode {
  if (typeof window === 'undefined') return 'player';
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'host' || window.location.hash === '#host') {
    return 'host';
  }
  return 'player';
}

function QuizAppContent() {
  const [mode, setMode] = useState<AppMode>(getInitialMode);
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

  // Synchronize clock first, then ensure tournament exists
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
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [clientId]);

  // Listen to Tournament state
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

  // Listen to current participant's own doc
  useEffect(() => {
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
  }, [clientId]);

  // Listen to all participants (Organizer Console) with matching where clause
  useEffect(() => {
    if (mode !== 'host') {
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
  }, [mode]);

  // Listen to current round buzzes under per-round subcollection
  const currentRoundId = tournament?.roundId ?? null;
  useEffect(() => {
    if (currentRoundId === null) {
      setRoundBuzzes([]);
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

  const switchMode = (nextMode: AppMode) => {
    setMode(nextMode);
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        null,
        '',
        nextMode === 'host' ? '#host' : window.location.pathname,
      );
    }
  };

  const sortedBuzzes = sortBuzzesFairly(roundBuzzes);

  if (mode === 'host') {
    return (
      <OrganizerConsoleView
        tournament={tournament}
        players={allPlayers}
        sortedBuzzes={sortedBuzzes}
        volumePct={volumePct}
        onChangeVolume={handleChangeVolume}
        onSwitchToPlayer={() => switchMode('player')}
      />
    );
  }

  return (
    <PlayerBuzzerView
      clientId={clientId}
      tournament={tournament}
      player={myPlayer}
      playerLoaded={playerLoaded}
      sortedBuzzes={sortedBuzzes}
      volumePct={volumePct}
      onChangeVolume={handleChangeVolume}
      onSwitchToHost={() => switchMode('host')}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QuizAppContent />
    </ErrorBoundary>
  );
}
