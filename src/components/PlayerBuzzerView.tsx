import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Lock, RotateCcw, Settings } from 'lucide-react';
import { getSyncedNowMs } from '../lib/clockSync';
import { MAX_DISPLAY_NAME_LENGTH } from '../lib/firebase';
import { registerOrUpdatePlayerName, sanitizeDisplayName, submitBuzz } from '../lib/quizService';
import { playBuzzSound, unlockQuizAudio } from '../lib/sound';
import { VolumeBar } from './VolumeBar';
import type { BuzzDoc, PlayerDoc, TournamentDoc } from '../types/quiz';

interface PlayerBuzzerViewProps {
  clientId: string;
  tournament: TournamentDoc | null;
  player: PlayerDoc | null;
  playerLoaded: boolean;
  sortedBuzzes: BuzzDoc[];
  volumePct: number;
  onChangeVolume: (next: number) => void;
}

export function PlayerBuzzerView({
  clientId,
  tournament,
  player,
  playerLoaded,
  sortedBuzzes,
  volumePct,
  onChangeVolume,
}: PlayerBuzzerViewProps) {
  const [nameInput, setNameInput] = useState<string>('');
  const [isReadyScreen, setIsReadyScreen] = useState<boolean>(false);
  const [isSubmittingName, setIsSubmittingName] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [buzzError, setBuzzError] = useState<string | null>(null);
  const [localPressedRound, setLocalPressedRound] = useState<number | null>(null);

  const buzzLockRef = useRef<number | null>(null);

  useEffect(() => {
    const unlock = () => {
      void unlockQuizAudio();
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
    };
  }, []);

  useEffect(() => {
    if (player?.displayName) {
      setNameInput((prev) => prev || player.displayName);
      setIsReadyScreen(true);
    }
  }, [player?.displayName]);

  useEffect(() => {
    if (playerLoaded && player === null && isReadyScreen) {
      sessionStorage.removeItem(`quiz_started_${clientId}`);
      setIsReadyScreen(false);
    }
  }, [playerLoaded, player, isReadyScreen, clientId]);

  useEffect(() => {
    if (tournament && localPressedRound !== null && tournament.roundId !== localPressedRound) {
      setLocalPressedRound(null);
      setBuzzError(null);
    }
    if (tournament && buzzLockRef.current !== null && tournament.roundId !== buzzLockRef.current) {
      buzzLockRef.current = null;
    }
  }, [tournament?.roundId, localPressedRound]);

  const handleStart = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    void unlockQuizAudio();

    const cleaned = sanitizeDisplayName(nameInput);
    if (!cleaned) {
      setFormError('お名前を入力してください。');
      return;
    }

    setIsSubmittingName(true);
    try {
      await registerOrUpdatePlayerName(clientId, cleaned);
      sessionStorage.setItem(`quiz_started_${clientId}`, '1');
      setIsReadyScreen(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '登録に失敗しました。');
    } finally {
      setIsSubmittingName(false);
    }
  };

  const handleChangeName = () => {
    sessionStorage.removeItem(`quiz_started_${clientId}`);
    setIsReadyScreen(false);
  };

  const questionNumber = tournament?.questionNumber ?? 0;
  const winnerBuzz = sortedBuzzes.length > 0 ? sortedBuzzes[0] : null;
  const hasAnyBuzz = sortedBuzzes.length > 0;
  const isLocallyLocked = tournament !== null && localPressedRound === tournament.roundId;
  const isLocked =
    !tournament ||
    tournament.status !== 'open' ||
    hasAnyBuzz ||
    isLocallyLocked;

  const triggerBuzz = () => {
    if (!tournament || isLocked) return;
    if (buzzLockRef.current === tournament.roundId) return;

    const targetRoundId = tournament.roundId;
    buzzLockRef.current = targetRoundId;
    setBuzzError(null);
    const pressedAtMs = getSyncedNowMs();
    setLocalPressedRound(targetRoundId);
    playBuzzSound();

    const activeName =
      player?.displayName || sanitizeDisplayName(nameInput) || '参加者';

    void submitBuzz({
      uid: clientId,
      playerName: activeName,
      roundId: targetRoundId,
      pressedAtMs,
    })
      .then((result) => {
        if (result !== 'accepted' && buzzLockRef.current === targetRoundId) {
          buzzLockRef.current = null;
          setLocalPressedRound((prev) => (prev === targetRoundId ? null : prev));
          if (result === 'error') {
            setBuzzError('送信に失敗しました。もう一度押してください。');
          }
        }
      })
      .catch(() => {
        if (buzzLockRef.current === targetRoundId) {
          buzzLockRef.current = null;
          setLocalPressedRound((prev) => (prev === targetRoundId ? null : prev));
          setBuzzError('通信エラーが発生しました。もう一度押してください。');
        }
      });
  };

  if (!isReadyScreen || !player) {
    return (
      <div className="min-h-dvh bg-slate-50 flex flex-col justify-between p-6 pt-safe pb-safe">
        <header className="flex items-center justify-between gap-4 max-w-lg w-full mx-auto">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            早押しクイズ大会
          </span>
          <a
            href="./owner.html"
            className="min-h-[44px] px-2 inline-flex items-center text-sm font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            主催者ページ
          </a>
        </header>

        <main className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-extrabold text-slate-900 tracking-tight">
              名前を入力して参加
            </h1>
            <p className="text-sm text-slate-600">
              最初にお名前を設定してスタートを押してください。
            </p>
          </div>

          <form onSubmit={handleStart} className="space-y-5">
            <div className="space-y-2">
              <label
                htmlFor="player-name-input"
                className="block text-sm font-semibold text-slate-800"
              >
                お名前（最大{MAX_DISPLAY_NAME_LENGTH}文字）
              </label>
              <input
                id="player-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={MAX_DISPLAY_NAME_LENGTH}
                placeholder="例：たなか"
                autoComplete="nickname"
                className="w-full min-h-[54px] px-4 rounded-2xl border border-slate-300 bg-white text-lg font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
              />
            </div>

            {formError && (
              <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmittingName}
              className="w-full min-h-[58px] rounded-2xl bg-red-600 hover:bg-red-500 active:scale-[0.98] text-white font-bold text-lg transition-transform disabled:bg-slate-300 disabled:text-slate-500 cursor-pointer whitespace-nowrap"
            >
              {isSubmittingName ? '準備中...' : 'スタート'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 space-y-1.5">
            <span className="text-xs font-semibold text-slate-500">音量設定</span>
            <VolumeBar
              volumePct={volumePct}
              onChangeVolume={onChangeVolume}
              variant="light"
              showTestButton
            />
          </div>
        </main>

        <footer className="max-w-lg w-full mx-auto text-center text-xs text-slate-400">
          スマホ・iPad対応 リアルタイム早押しシステム
        </footer>
      </div>
    );
  }

  const myScore = Math.max(0, player.score);
  const isMeWinner = winnerBuzz?.uid === clientId;

  let lockedPrimaryLabel = '回答ロック中';
  let lockedSubLabel = '次の問題までお待ちください';

  if (isMeWinner) {
    lockedPrimaryLabel = '回答権を獲得！';
    lockedSubLabel = '口頭で回答してください';
  } else if (winnerBuzz) {
    lockedPrimaryLabel = `${winnerBuzz.playerName} さんが回答中`;
    lockedSubLabel = '他の人が回答したためロックされました';
  } else if (isLocallyLocked) {
    lockedPrimaryLabel = '回答を送信中...';
    lockedSubLabel = '判定をお待ちください';
  } else if (tournament?.status === 'paused') {
    lockedPrimaryLabel = '一時停止中';
    lockedSubLabel = '主催者の再開をお待ちください';
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-white flex flex-col justify-between px-4 pt-safe pb-safe select-none">
      <div className="flex items-center justify-between gap-3 max-w-3xl w-full mx-auto">
        <button
          type="button"
          onClick={handleChangeName}
          className="min-h-[44px] px-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="名前を変更"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>名前変更</span>
        </button>

        <div className="flex items-center gap-2 text-xs text-slate-300 font-medium truncate">
          <span className="truncate max-w-[140px]">{player.displayName}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="font-mono-num text-white font-bold whitespace-nowrap">{myScore}点</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="font-mono-num text-slate-400 whitespace-nowrap">問題数 {questionNumber}</span>
        </div>

        <a
          href="./owner.html"
          className="min-h-[44px] px-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-300 whitespace-nowrap shrink-0"
          aria-label="主催者ページ"
        >
          <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          <span>主催者</span>
        </a>
      </div>

      <main className="flex-1 flex flex-col items-center justify-center py-4 gap-3">
        {buzzError && (
          <p className="text-xs font-semibold text-rose-300 bg-rose-950/70 border border-rose-700 rounded-xl px-3.5 py-2">
            {buzzError}
          </p>
        )}
        <button
          type="button"
          disabled={isLocked}
          onPointerDown={(e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            triggerBuzz();
          }}
          onClick={() => {
            triggerBuzz();
          }}
          aria-label={isLocked ? lockedPrimaryLabel : '早押し回答ボタン'}
          className={
            isLocked
              ? 'w-[min(86vw,60dvh,460px)] aspect-square rounded-full bg-slate-600 text-slate-200 border-4 border-slate-500 translate-y-2 shadow-[0_4px_0_0_#334155] flex flex-col items-center justify-center gap-3 px-6 text-center cursor-not-allowed transition-all duration-100 focus:outline-none'
              : 'w-[min(86vw,60dvh,460px)] aspect-square rounded-full bg-red-600 hover:bg-red-500 active:bg-red-700 text-white border-4 border-red-400/60 shadow-[0_14px_0_0_#991b1b,0_24px_56px_rgba(220,38,38,0.42)] active:translate-y-2 active:shadow-[0_4px_0_0_#991b1b] flex flex-col items-center justify-center gap-2 px-6 text-center cursor-pointer transition-all duration-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white'
          }
        >
          {isLocked ? (
            <>
              <Lock className="w-9 h-9 text-slate-300 shrink-0" aria-hidden="true" />
              <span className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight text-balance">
                {lockedPrimaryLabel}
              </span>
              <span className="text-xs sm:text-sm font-medium text-slate-300">
                {lockedSubLabel}
              </span>
            </>
          ) : (
            <>
              <span className="font-display text-4xl sm:text-5xl font-black tracking-tight">
                早押し！
              </span>
              <span className="text-sm sm:text-base font-semibold text-red-100">
                タップして回答する
              </span>
            </>
          )}
        </button>
      </main>

      <div className="max-w-md w-full mx-auto space-y-1.5">
        {tournament && tournament.lastOutcome !== 'none' && tournament.lastWinnerName && (
          <p className="text-center text-xs text-slate-400">
            前問結果:{' '}
            {tournament.lastOutcome === 'correct'
              ? `○ ${tournament.lastWinnerName} (${tournament.lastPointsDelta >= 0 ? `+${tournament.lastPointsDelta}` : tournament.lastPointsDelta}点)`
              : tournament.lastOutcome === 'incorrect'
                ? `× ${tournament.lastWinnerName}${tournament.lastPointsDelta < 0 ? ` (${tournament.lastPointsDelta}点)` : ''}`
                : 'リセット'}
          </p>
        )}
        <VolumeBar
          volumePct={volumePct}
          onChangeVolume={onChangeVolume}
          variant="dark"
        />
      </div>
    </div>
  );
}
