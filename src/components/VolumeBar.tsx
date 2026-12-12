import { Volume2, VolumeX } from 'lucide-react';
import { playVolumePreviewSound } from '../lib/sound';

interface VolumeBarProps {
  volumePct: number;
  onChangeVolume: (next: number) => void;
  variant?: 'light' | 'dark';
  showTestButton?: boolean;
}

export function VolumeBar({
  volumePct,
  onChangeVolume,
  variant = 'light',
  showTestButton = false,
}: VolumeBarProps) {
  const isDark = variant === 'dark';

  const handleToggleMute = () => {
    if (volumePct > 0) {
      onChangeVolume(0);
    } else {
      onChangeVolume(100);
      playVolumePreviewSound();
    }
  };

  return (
    <div className="flex items-center gap-3 w-full">
      <button
        type="button"
        onClick={handleToggleMute}
        aria-label={volumePct === 0 ? 'ミュート解除' : 'ミュートにする'}
        className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
          isDark
            ? 'text-slate-300 hover:text-white hover:bg-slate-800'
            : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
        }`}
      >
        {volumePct === 0 ? (
          <VolumeX className="w-5 h-5" aria-hidden="true" />
        ) : (
          <Volume2 className="w-5 h-5" aria-hidden="true" />
        )}
      </button>

      <div className="flex-1 flex items-center gap-3 min-w-0">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={volumePct}
          aria-label="音量調整"
          onChange={(e) => onChangeVolume(Number(e.target.value))}
          onPointerUp={() => {
            if (volumePct > 0) playVolumePreviewSound();
          }}
          className={`w-full h-3 rounded-lg appearance-none cursor-pointer ${
            isDark
              ? 'bg-slate-800 accent-red-500'
              : 'bg-slate-200 accent-slate-900'
          }`}
        />
        <span
          className={`font-mono-num text-xs font-bold min-w-[42px] text-right whitespace-nowrap ${
            isDark ? 'text-slate-300' : 'text-slate-700'
          }`}
        >
          {volumePct === 100 ? 'MAX' : `${volumePct}%`}
        </span>
      </div>

      {showTestButton && (
        <button
          type="button"
          onClick={() => playVolumePreviewSound()}
          className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            isDark
              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
          }`}
        >
          テスト音
        </button>
      )}
    </div>
  );
}
