import { useEffect, useState } from 'react';
import { Maximize2, Minimize2, Settings } from 'lucide-react';
import type { BuzzDoc, PlayerDoc, TournamentDoc } from '../types/quiz';

interface ScoreScreenViewProps {
  tournament: TournamentDoc | null;
  players: PlayerDoc[];
  sortedBuzzes: BuzzDoc[];
}

export function ScoreScreenView({
  tournament,
  players,
  sortedBuzzes,
}: ScoreScreenViewProps) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {
        // Fullscreen may be restricted inside some embeds
      });
    } else {
      void document.exitFullscreen().catch(() => {
        // ignore
      });
    }
  };

  // Keep participants in fixed podium order by join time so columns don't jump around
  const orderedPlayers = [...players].sort((a, b) => {
    const aMs = a.joinedAt ? a.joinedAt.toMillis() : Number.MAX_SAFE_INTEGER;
    const bMs = b.joinedAt ? b.joinedAt.toMillis() : Number.MAX_SAFE_INTEGER;
    if (aMs !== bMs) return aMs - bMs;
    return a.uid.localeCompare(b.uid);
  });

  const winnerBuzz = sortedBuzzes.length > 0 ? sortedBuzzes[0] : null;
  const questionNumber = tournament?.questionNumber ?? 0;
  const playerCount = orderedPlayers.length;
  const maxScore = orderedPlayers.reduce((max, p) => Math.max(max, Math.max(0, p.score)), 0);

  // Dynamically fit stacked □ blocks to ~12 columns and viewport height without overflowing
  const stepPoints = maxScore > 20 ? Math.ceil(maxScore / 18) : 1;
  const useCompactBlocks = maxScore > 9;

  const blockSizeClass =
    playerCount >= 10
      ? useCompactBlocks
        ? 'w-6 h-4 sm:w-8 sm:h-5 md:w-10 md:h-5 border-2'
        : 'w-7 h-7 sm:w-9 sm:h-9 md:w-11 md:h-11 border-2 sm:border-[3px]'
      : playerCount >= 7
        ? useCompactBlocks
          ? 'w-7 h-4 sm:w-10 sm:h-5 md:w-12 md:h-5 border-2'
          : 'w-8 h-8 sm:w-11 sm:h-11 md:w-12 md:h-12 border-[3px]'
        : useCompactBlocks
          ? 'w-9 h-4 sm:w-12 sm:h-5 md:w-14 md:h-5 border-2'
          : 'w-10 h-10 sm:w-14 sm:h-14 md:w-16 md:h-16 border-[3px]';

  return (
    <div className="min-h-dvh bg-white text-slate-900 flex flex-col justify-between px-3 sm:px-6 pt-safe pb-safe select-none">
      {/* Slim Broadcast Header */}
      <header className="w-full max-w-7xl mx-auto min-h-[56px] flex items-center justify-between gap-4 border-b border-slate-200 py-2">
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="font-display text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
            早押しクイズ大会
          </h1>
          <span className="font-mono-num text-sm sm:text-base font-bold text-slate-700 whitespace-nowrap">
            問題数 {questionNumber}
          </span>
          {stepPoints > 1 && (
            <span className="font-mono-num text-xs sm:text-sm text-slate-500 whitespace-nowrap">
              □ = {stepPoints}点
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs sm:text-sm font-semibold text-slate-600 whitespace-nowrap hidden sm:inline">
            {winnerBuzz
              ? `${winnerBuzz.playerName} さんが回答中`
              : tournament?.status === 'paused'
                ? '一時停止中'
                : '早押し受付中'}
          </span>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? '全画面を終了' : '全画面表示'}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{isFullscreen ? '通常表示' : '全画面'}</span>
          </button>

          <a
            href="./owner.html"
            aria-label="主催者ページ"
            className="min-h-[44px] px-2.5 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">主催者</span>
          </a>
        </div>
      </header>

      {/* Main Stage: Stacked □ Blocks Growing Upward Above Each Vertical Nameplate */}
      <main className="flex-1 w-full max-w-7xl mx-auto flex flex-col justify-end py-4 sm:py-6 min-h-0">
        {orderedPlayers.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2">
            <p className="font-display text-2xl sm:text-3xl font-bold text-slate-800">
              参加者の登録を待っています
            </p>
            <p className="text-sm sm:text-base text-slate-500">
              回答画面で名前を入れてスタートすると、ここに得点ブロックが表示されます。
            </p>
          </div>
        ) : (
          <div className="flex items-end justify-center gap-1 sm:gap-2.5 md:gap-4 w-full overflow-x-auto pb-1">
            {orderedPlayers.map((p) => {
              const safeScore = Math.max(0, p.score);
              const isAnswering = winnerBuzz?.uid === p.uid;
              const blockCount =
                stepPoints === 1 ? safeScore : Math.floor(safeScore / stepPoints);
              const hasRemainderBlock = stepPoints > 1 && safeScore % stepPoints > 0;

              return (
                <div
                  key={p.uid}
                  className={`flex flex-col items-center justify-end min-w-[42px] sm:min-w-[56px] flex-1 max-w-[140px] rounded-2xl px-0.5 sm:px-1.5 pt-2 pb-1.5 transition-colors ${
                    isAnswering
                      ? 'bg-red-50 ring-2 ring-red-500'
                      : 'bg-transparent'
                  }`}
                >
                  {/* Answering indicator & numeric score above the stack */}
                  <div className="mb-2 sm:mb-3 flex flex-col items-center gap-0.5 text-center">
                    {isAnswering && (
                      <span className="text-[11px] sm:text-sm font-extrabold tracking-wide text-red-600 whitespace-nowrap">
                        回答権
                      </span>
                    )}
                    <span
                      className={`font-mono-num font-black text-slate-900 tabular-nums whitespace-nowrap ${
                        playerCount >= 10
                          ? 'text-base sm:text-xl md:text-2xl'
                          : 'text-xl sm:text-2xl md:text-3xl'
                      }`}
                    >
                      {safeScore}
                      <span className="text-[11px] sm:text-sm font-bold text-slate-500 ml-0.5">
                        点
                      </span>
                    </span>
                  </div>

                  {/* Stacked □ blocks growing upward from baseline, connected edge-to-edge */}
                  <div
                    className="flex flex-col-reverse items-center justify-start min-h-[32px]"
                    aria-label={`${p.displayName} ${safeScore}点`}
                  >
                    {Array.from({ length: blockCount }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`${blockSizeClass} ${idx > 0 ? 'border-b-0' : ''} ${
                          isAnswering
                            ? 'border-red-600 bg-red-100'
                            : 'border-slate-900 bg-sky-100'
                        }`}
                      />
                    ))}
                    {hasRemainderBlock && (
                      <div
                        className={`${
                          playerCount >= 10 ? 'w-6 sm:w-8 md:w-10' : 'w-9 sm:w-12 md:w-14'
                        } h-2.5 sm:h-3 border-2 border-dashed ${
                          blockCount > 0 ? 'border-b-0' : ''
                        } ${
                          isAnswering
                            ? 'border-red-600 bg-red-50'
                            : 'border-slate-700 bg-sky-50'
                        }`}
                      />
                    )}
                  </div>

                  {/* Baseline & Vertical Participant Nameplate */}
                  <div className="w-full mt-2.5 pt-2.5 border-t-2 border-slate-800 flex justify-center h-28 sm:h-36 md:h-40 overflow-hidden">
                    <p
                      className={`writing-vertical font-display font-black tracking-wider leading-tight text-left ${
                        playerCount >= 10
                          ? 'text-sm sm:text-lg md:text-xl'
                          : 'text-base sm:text-xl md:text-2xl'
                      } ${isAnswering ? 'text-red-700' : 'text-slate-900'}`}
                      title={p.displayName}
                    >
                      {p.displayName}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Previous Round Outcome Footer */}
      <footer className="w-full max-w-7xl mx-auto min-h-[28px] text-center text-xs sm:text-sm text-slate-500">
        {tournament && tournament.lastOutcome !== 'none' && tournament.lastWinnerName ? (
          <span>
            前問結果:{' '}
            {tournament.lastOutcome === 'correct'
              ? `○ ${tournament.lastWinnerName} (${tournament.lastPointsDelta >= 0 ? `+${tournament.lastPointsDelta}` : tournament.lastPointsDelta}点)`
              : tournament.lastOutcome === 'incorrect'
                ? `× ${tournament.lastWinnerName}${tournament.lastPointsDelta < 0 ? ` (${tournament.lastPointsDelta}点)` : ''}`
                : 'リセット'}
          </span>
        ) : (
          <span>リアルタイム得点スクリーン</span>
        )}
      </footer>
    </div>
  );
}
