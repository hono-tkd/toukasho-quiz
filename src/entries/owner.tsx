import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { OrganizerConsoleView } from '../components/OrganizerConsoleView';
import { useTournamentSync } from '../hooks/useTournamentSync';
import '../index.css';

function OwnerEntry() {
  const {
    volumePct,
    onChangeVolume,
    tournament,
    allPlayers,
    sortedBuzzes,
  } = useTournamentSync({ subscribeAllPlayers: true });

  return (
    <OrganizerConsoleView
      tournament={tournament}
      players={allPlayers}
      sortedBuzzes={sortedBuzzes}
      volumePct={volumePct}
      onChangeVolume={onChangeVolume}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <OwnerEntry />
  </ErrorBoundary>,
);
