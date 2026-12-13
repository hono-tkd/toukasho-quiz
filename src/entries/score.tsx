import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ScoreScreenView } from '../components/ScoreScreenView';
import { useTournamentSync } from '../hooks/useTournamentSync';
import '../index.css';

function ScoreEntry() {
  const {
    tournament,
    allPlayers,
    sortedBuzzes,
  } = useTournamentSync({ subscribeAllPlayers: true });

  return (
    <ScoreScreenView
      tournament={tournament}
      players={allPlayers}
      sortedBuzzes={sortedBuzzes}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ScoreEntry />
  </ErrorBoundary>,
);
