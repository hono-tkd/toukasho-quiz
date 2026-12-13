import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { PlayerBuzzerView } from '../components/PlayerBuzzerView';
import { useTournamentSync } from '../hooks/useTournamentSync';
import '../index.css';

function PlayerEntry() {
  const {
    clientId,
    volumePct,
    onChangeVolume,
    tournament,
    myPlayer,
    playerLoaded,
    sortedBuzzes,
  } = useTournamentSync({ subscribeMyPlayer: true });

  return (
    <PlayerBuzzerView
      clientId={clientId}
      tournament={tournament}
      player={myPlayer}
      playerLoaded={playerLoaded}
      sortedBuzzes={sortedBuzzes}
      volumePct={volumePct}
      onChangeVolume={onChangeVolume}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <PlayerEntry />
  </ErrorBoundary>,
);
