import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Disc3,
  Minus,
  Monitor,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getClockSyncState } from '../lib/clockSync';
import {
  judgeAndResetRound,
  resetAllTournamentData,
  resetBuzzerForNextRound,
  setScoringConfig,
  setTournamentStatus,
} from '../lib/quizService';
import {
  playBuzzSound,
  playCorrectSound,
  playDrumrollSound,
  playIncorrectSound,
  stopDrumrollSound,
  unlockQuizAudio,
} from '../lib/sound';
import { VolumeBar } from './VolumeBar';
import type { BuzzDoc, PlayerDoc, TournamentDoc } from '../types/quiz';

interface OrganizerConsoleViewProps {
  tournament: TournamentDoc | null;
  players: PlayerDoc[];
  sortedBuzzes: BuzzDoc[];
  volumePct: number;
  onChangeVolume: (next: number) => void;
}

const ORGANIZER_BUZZ_SOUND_KEY = 'quiz_organizer_buzz_sound_enabled';

function getInitialOrganizerBuzzSound(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(ORGANIZER_BUZZ_SOUND_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function OrganizerConsoleView({
  tournament,
  players,
  sortedBuzzes,
  volumePct,
  onChangeVolume,
}: OrganizerConsoleViewProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [showResetAllModal, setShowResetAllModal] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isDrumrollPlaying, setIsDrumrollPlaying] = useState<boolean>(false);
  const [ownerBuzzSoundEnabled, setOwnerBuzzSoundEnabled] = useState<boolean>(
    getInitialOrganizerBuzzSound,
  );

  const lastRungRoundIdRef = useRef<number | null>(null);

  useEffect(() => {
    const handleUnlock = () => {
      void unlockQuizAudio();
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
      stopDrumrollSound();
    };
  }, []);

  // Automatically ring the buzz sound on the organizer device when enabled
  useEffect(() => {
    if (!tournament || sortedBuzzes.length === 0) return;
    if (sortedBuzzes[0].roundId !== tournament.roundId) return;
    if (lastRungRoundIdRef.current !== tournament.roundId) {
      lastRungRoundIdRef.current = tournament.roundId;
      if (ownerBuzzSoundEnabled) {
        playBuzzSound();
      }
    }
  }, [tournament?.roundId, sortedBuzzes, ownerBuzzSoundEnabled]);

  const handleToggleOrganizerBuzzSound = () => {
    const next = !ownerBuzzSoundEnabled;
    setOwnerBuzzSoundEnabled(next);
    try {
      window.localStorage.setItem(ORGANIZER_BUZZ_SOUND_KEY, String(next));
    } catch {
      // ignore storage error
    }
    if (next) {
      void unlockQuizAudio();
    }
  };

  const handleToggleDrumroll = () => {
    if (isDrumrollPlaying) {
      stopDrumrollSound();
      setIsDrumrollPlaying(false);
    } else {
      setIsDrumrollPlaying(true);
      playDrumrollSound(() => {
        setIsDrumrollPlaying(false);
      });
    }
  };

  const winnerBuzz = sortedBuzzes.length > 0 ? sortedBuzzes[0] : null;
  const winnerPlayer = winnerBuzz
    ? players.find((p) => p.uid === winnerBuzz.uid) ?? null
    : null;
  const sortedPlayers = [...players].sort((a, b) => {
    const scoreDiff = Math.max(0, b.score) - Math.max(0, a.score);
    if (scoreDiff !== 0) return scoreDiff;
    return a.displayName.localeCompare(b.displayName, 'ja');
  });

  const questionNumber = tournament?.questionNumber ?? 0;
  const pointsPerCorrect = tournament?.pointsPerCorrect ?? 1;
  const penaltyPerWrong = tournament?.penaltyPerWrong ?? 0;
  const clockState = getClockSyncState();

  const handleJudge = async (isCorrect: boolean) => {
    if (!tournament || !winnerBuzz || busyAction) return;
    setActionError(null);
    setBusyAction(isCorrect ? 'correct' : 'incorrect');
    try {
      const delta = isCorrect ? pointsPerCorrect : -penaltyPerWrong;
      if (isCorrect) {
        playCorrectSound();
      } else {
        playIncorrectSound();
      }
      await judgeAndResetRound({
        currentRoundId: tournament.roundId,
        currentQuestionNumber: questionNumber,
        winnerUid: winnerBuzz.uid,
        winnerName: winnerPlayer?.displayName || winnerBuzz.playerName,
        winnerCurrentScore: winnerPlayer?.score ?? 0,
        isCorrect,
        pointsDelta: delta,
        playerExists: Boolean(winnerPlayer),
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '判定処理に失敗しました。');
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualResetBuzzer = async () => {
    if (!tournament || busyAction) return;
    setActionError(null);
    setBusyAction('reset_buzzer');
    try {
      await resetBuzzerForNextRound(tournament.roundId, questionNumber);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'リセットに失敗しました。');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTogglePause = async () => {
    if (!tournament || busyAction) return;
    setActionError(null);
    setBusyAction('toggle_pause');
    try {
      const nextStatus = tournament.status === 'paused' ? 'open' : 'paused';
      await setTournamentStatus(nextStatus);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '状態の切り替えに失敗しました。');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetAll = async (clearPlayers: boolean) => {
    if (!tournament || busyAction) return;
    setActionError(null);
    setBusyAction('reset_all');
    try {
      await resetAllTournamentData({
        currentRoundId: tournament.roundId,
        players,
        clearPlayers,
      });
      setShowResetAllModal(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '全リセットに失敗しました。');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col pb-safe">
      {/* Top Bar with edge-mounted Reset All button */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 pt-safe">
        <div className="max-w-6xl mx-auto min-h-[56px] flex items-center justify-between gap-3">
          <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            主催者ページ
          </span>

          <nav className="flex items-center gap-3 sm:gap-5">
            <a
              href="./score.html"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-2 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-800 hover:text-red-600 whitespace-nowrap shrink-0"
            >
              <Monitor className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>得点スクリーン</span>
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setShowResetAllModal(true)}
            disabled={busyAction !== null || !tournament}
            className="min-h-[44px] px-3.5 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 active:scale-[0.98] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-transform cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>全リセット</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 flex flex-col justify-between gap-6">
        <div className="space-y-6">
        {actionError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl px-4 py-3 text-sm font-medium">
            {actionError}
          </div>
        )}

        {/* Volume Slider Bar & Drumroll Sound Button */}
        <section className="bg-white border border-slate-200 rounded-2xl px-4 sm:px-6 py-3 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 flex-1 min-w-0">
            <span className="text-xs sm:text-sm font-bold text-slate-800 whitespace-nowrap shrink-0">
              効果音音量
            </span>
            <div className="flex-1 min-w-0">
              <VolumeBar
                volumePct={volumePct}
                onChangeVolume={onChangeVolume}
                variant="light"
                showTestButton
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleOrganizerBuzzSound}
              aria-pressed={ownerBuzzSoundEnabled}
              className={`min-h-[48px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                ownerBuzzSoundEnabled
                  ? 'bg-slate-900 hover:bg-slate-800 text-white'
                  : 'border border-slate-300 bg-white hover:bg-slate-100 text-slate-600'
              }`}
            >
              {ownerBuzzSoundEnabled ? (
                <>
                  <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>主催者の回答音: ON</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>主催者の回答音: OFF</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleDrumroll}
              className={`min-h-[48px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-transform active:scale-[0.98] cursor-pointer ${
                isDrumrollPlaying
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
              }`}
            >
              {isDrumrollPlaying ? (
                <>
                  <Square className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  <span>ドラムロール停止</span>
                </>
              ) : (
                <>
                  <Disc3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>ドラムロール</span>
                </>
              )}
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Question Count, Scoring Settings & Manual Judgment */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-6">
            <div className="space-y-4 pb-4 border-b border-slate-100">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  問題数: <span className="font-mono-num">{questionNumber}</span>
                </h1>
                <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500">
                  <span>
                    {winnerBuzz
                      ? '回答権確定（ボタンロック中）'
                      : tournament?.status === 'paused'
                        ? '一時停止中'
                        : '早押し受付中'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">参加者 {players.length}名</span>
                </div>
              </div>

              {/* Adjustable Correct Points & Wrong Penalty */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5">
                  <span className="text-xs sm:text-sm font-bold text-slate-700 whitespace-nowrap">
                    正解時の得点
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pointsPerCorrect <= 1}
                      onClick={() =>
                        void setScoringConfig({ pointsPerCorrect: pointsPerCorrect - 1 })
                      }
                      aria-label="正解時の得点を減らす"
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="font-mono-num text-sm sm:text-base font-extrabold text-emerald-700 min-w-[52px] text-center">
                      +{pointsPerCorrect}点
                    </span>
                    <button
                      type="button"
                      disabled={pointsPerCorrect >= 100}
                      onClick={() =>
                        void setScoringConfig({ pointsPerCorrect: pointsPerCorrect + 1 })
                      }
                      aria-label="正解時の得点を増やす"
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5">
                  <span className="text-xs sm:text-sm font-bold text-slate-700 whitespace-nowrap">
                    誤答時の失点
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={penaltyPerWrong <= 0}
                      onClick={() =>
                        void setScoringConfig({ penaltyPerWrong: penaltyPerWrong - 1 })
                      }
                      aria-label="誤答時の失点を減らす"
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="font-mono-num text-sm sm:text-base font-extrabold text-rose-700 min-w-[52px] text-center">
                      {penaltyPerWrong === 0 ? '0点' : `-${penaltyPerWrong}点`}
                    </span>
                    <button
                      type="button"
                      disabled={penaltyPerWrong >= 100}
                      onClick={() =>
                        void setScoringConfig({ penaltyPerWrong: penaltyPerWrong + 1 })
                      }
                      aria-label="誤答時の失点を増やす"
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {winnerBuzz ? (
              <div className="space-y-5">
                <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 space-y-2">
                  <div className="flex items-center justify-between gap-3 text-xs text-slate-300">
                    <span>1位（最速回答者）</span>
                    <span className="font-mono-num">
                      現在 {Math.max(0, winnerPlayer?.score ?? 0)}点
                    </span>
                  </div>
                  <p className="font-display text-3xl sm:text-4xl font-black tracking-tight break-words">
                    {winnerPlayer?.displayName || winnerBuzz.playerName}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleJudge(true)}
                    className="min-h-[60px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-bold text-base sm:text-lg inline-flex items-center justify-center gap-2 transition-transform disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>正解 (+{pointsPerCorrect}点 ＆ リセット)</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleJudge(false)}
                    className="min-h-[60px] px-5 rounded-2xl bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white font-bold text-base sm:text-lg inline-flex items-center justify-center gap-2 transition-transform disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <X className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>
                      不正解 ({penaltyPerWrong > 0 ? `-${penaltyPerWrong}点` : '0点'} ＆ リセット)
                    </span>
                  </button>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleManualResetBuzzer()}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>判定せずリセット</span>
                  </button>
                </div>

                {sortedBuzzes.length > 1 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <h2 className="text-xs font-bold text-slate-500">
                      押下時刻順（公平なタイムスタンプ判定）
                    </h2>
                    <ul className="divide-y divide-slate-100 max-h-44 overflow-y-auto overscroll-contain pr-1">
                      {sortedBuzzes.map((buzz, index) => {
                        const diffSec =
                          (buzz.clientPressedAtMs - winnerBuzz.clientPressedAtMs) / 1000;
                        const pName =
                          players.find((p) => p.uid === buzz.uid)?.displayName ||
                          buzz.playerName;
                        return (
                          <li
                            key={buzz.uid}
                            className="py-2.5 flex items-center justify-between gap-3 text-sm"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono-num text-xs font-bold text-slate-500 w-6">
                                {index + 1}位
                              </span>
                              <span className="font-semibold text-slate-900 truncate">
                                {pName}
                              </span>
                            </div>
                            <span className="font-mono-num text-xs text-slate-500 whitespace-nowrap">
                              {index === 0 ? '基準 (0.000秒)' : `+${diffSec.toFixed(3)}秒`}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-1.5">
                  <p className="text-base font-bold text-slate-800">
                    {tournament?.status === 'paused'
                      ? '早押しは一時停止中です'
                      : '参加者の早押しを待っています'}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-500">
                    誰かが赤いボタンを押すと押下時刻順に表示され、自動でロックされます。
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={busyAction !== null || !tournament}
                    onClick={() => void handleTogglePause()}
                    className="min-h-[52px] px-4 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {tournament?.status === 'paused' ? (
                      <>
                        <Play className="w-4 h-4" aria-hidden="true" />
                        <span>早押しを再開する</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-4 h-4" aria-hidden="true" />
                        <span>早押しを一時停止</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null || !tournament}
                    onClick={() => void handleManualResetBuzzer()}
                    className="min-h-[52px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>ボタン状態をリセット</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Right Column: Compact Scrollable Participant Scoreboard (No ±1 buttons, floored at 0) */}
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-100 shrink-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                参加者スコア一覧
              </h2>
              <span className="text-xs font-mono-num text-slate-500">
                {sortedPlayers.length}名 · 最低0点
              </span>
            </div>

            {sortedPlayers.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                まだ参加者が登録されていません。参加者が回答画面で名前を入れてスタートするとここに表示されます。
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[38dvh] lg:max-h-[430px] overflow-y-auto overscroll-contain pr-1">
                {sortedPlayers.map((p, idx) => {
                  const isBuzzedFirst = winnerBuzz?.uid === p.uid;
                  const safeScore = Math.max(0, p.score);
                  return (
                    <li
                      key={p.uid}
                      className={`py-2.5 px-2.5 flex items-center justify-between gap-3 ${
                        isBuzzedFirst ? 'bg-red-50/70 rounded-xl' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono-num text-xs font-bold text-slate-400 w-5 shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm sm:text-base font-bold text-slate-900 truncate">
                            {p.displayName}
                          </p>
                          {isBuzzedFirst && (
                            <p className="text-xs font-semibold text-red-600">回答権獲得中</p>
                          )}
                        </div>
                      </div>

                      <span className="font-mono-num text-base sm:text-lg font-extrabold text-slate-900 whitespace-nowrap shrink-0">
                        {safeScore}点
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
        </div>

        {/* Lower utility area (fills spare space on iPad with easy reload button) */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[48px] px-5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 active:scale-[0.98] text-slate-700 text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-transform"
          >
            <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>画面を再読み込み</span>
          </button>

          <p className="text-xs text-slate-400 font-mono-num">
            時刻同期: {clockState.synced ? `完了 (RTT ${clockState.rttMs}ms)` : 'ローカル基準'}
          </p>
        </div>
      </main>

      {/* In-app Reset All Confirmation Modal */}
      {showResetAllModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-all-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 space-y-5">
            <div className="space-y-2">
              <h2 id="reset-all-title" className="font-display text-xl font-bold text-slate-900">
                すべてをリセットしますか？
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                問題数を0に戻し、全参加者の点数とボタンの状態をリセットします。参加者の名前を残したまま点数だけ0にするか、参加者リストもすべて削除するか選べます。
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleResetAll(false)}
                className="w-full min-h-[50px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                全参加者の点数を0に戻す（名前は残す）
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleResetAll(true)}
                className="w-full min-h-[50px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                参加者リストも含めて完全に全リセット
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setShowResetAllModal(false)}
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
