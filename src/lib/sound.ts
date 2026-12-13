const VOLUME_STORAGE_KEY = 'quiz_buzzer_volume_pct';
const DEFAULT_VOLUME_PCT = 85;

const BASE = import.meta.env.BASE_URL || './';
const AUDIO_PATHS = {
  correct: `${BASE}assets/aistudio/Quiz-Ding_Dong02-2_Fast-Single__c65567ab.mp3`,
  incorrect: `${BASE}assets/aistudio/Quiz-Buzzer02-1_Mid__39b94520.mp3`,
  buzz: `${BASE}assets/aistudio/Quiz-Button04-1_Fast__71d0882b.mp3`,
  drumroll: `${BASE}assets/aistudio/Quiz-Results01-1_22f1dc0f.mp3`,
} as const;

export type SoundKey = keyof typeof AUDIO_PATHS;

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let compressor: DynamicsCompressorNode | null = null;

const rawBuffers = new Map<SoundKey, ArrayBuffer>();
const decodedBuffers = new Map<SoundKey, AudioBuffer>();
let activeDrumrollSource: AudioBufferSourceNode | null = null;
let activeDrumrollHtmlAudio: HTMLAudioElement | null = null;

function clampVolumePct(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_VOLUME_PCT;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function getVolumePercent(): number {
  if (typeof window === 'undefined') return DEFAULT_VOLUME_PCT;
  try {
    const stored = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (stored !== null) {
      return clampVolumePct(Number(stored));
    }
  } catch {
    // ignore storage error
  }
  return DEFAULT_VOLUME_PCT;
}

function volumePctToGain(pct: number): number {
  if (pct <= 0) return 0;
  // Boost gain curve with limiter so MAX (100%) projects loudly over voices
  const normalized = pct / 100;
  return Math.min(1.6, Math.pow(normalized, 0.72) * 1.6);
}

export function setVolumePercent(pct: number): number {
  const clamped = clampVolumePct(pct);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // ignore storage error
    }
  }
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(volumePctToGain(clamped), audioCtx.currentTime, 0.015);
  }
  if (activeDrumrollHtmlAudio) {
    activeDrumrollHtmlAudio.volume = clamped / 100;
  }
  return clamped;
}

function ensureAudioContext(): { ctx: AudioContext; output: AudioNode } | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!audioCtx) {
    audioCtx = new Ctx();
    compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-10, audioCtx.currentTime);
    compressor.knee.setValueAtTime(6, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(12, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.002, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.12, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(volumePctToGain(getVolumePercent()), audioCtx.currentTime);

    compressor.connect(masterGain);
    masterGain.connect(audioCtx.destination);
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }

  if (!compressor || !masterGain) return null;
  masterGain.gain.setValueAtTime(volumePctToGain(getVolumePercent()), audioCtx.currentTime);
  return { ctx: audioCtx, output: compressor };
}

async function fetchRawAudio(key: SoundKey): Promise<ArrayBuffer | null> {
  const cached = rawBuffers.get(key);
  if (cached) return cached;
  try {
    const res = await fetch(AUDIO_PATHS[key]);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    rawBuffers.set(key, buf);
    return buf;
  } catch {
    return null;
  }
}

async function getDecodedBuffer(key: SoundKey, ctx: AudioContext): Promise<AudioBuffer | null> {
  const cached = decodedBuffers.get(key);
  if (cached) return cached;
  const raw = await fetchRawAudio(key);
  if (!raw) return null;
  try {
    const decoded = await ctx.decodeAudioData(raw.slice(0));
    decodedBuffers.set(key, decoded);
    return decoded;
  } catch {
    return null;
  }
}

export function preloadQuizSounds(): void {
  if (typeof window === 'undefined') return;
  (Object.keys(AUDIO_PATHS) as SoundKey[]).forEach((key) => {
    void fetchRawAudio(key);
  });
}

export function isAudioUnlocked(): boolean {
  return Boolean(audioCtx && audioCtx.state === 'running');
}

export async function unlockQuizAudio(): Promise<boolean> {
  const audio = ensureAudioContext();
  if (!audio) return false;
  try {
    if (audio.ctx.state === 'suspended') {
      await audio.ctx.resume();
    }
    await Promise.all(
      (Object.keys(AUDIO_PATHS) as SoundKey[]).map((key) => getDecodedBuffer(key, audio.ctx)),
    );
    return audio.ctx.state === 'running';
  } catch {
    return false;
  }
}

function playFallbackHtmlAudio(key: SoundKey, onEnded?: () => void): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  const el = new Audio(AUDIO_PATHS[key]);
  el.volume = getVolumePercent() / 100;
  if (onEnded) {
    el.addEventListener('ended', onEnded, { once: true });
  }
  void el.play().catch(() => {
    onEnded?.();
  });
  return el;
}

function playSound(key: SoundKey, onEnded?: () => void): void {
  if (getVolumePercent() <= 0) {
    onEnded?.();
    return;
  }

  const audio = ensureAudioContext();
  if (!audio) {
    playFallbackHtmlAudio(key, onEnded);
    return;
  }

  const { ctx, output } = audio;
  const cached = decodedBuffers.get(key);
  if (cached && ctx.state === 'running') {
    const source = ctx.createBufferSource();
    source.buffer = cached;
    source.connect(output);
    if (key === 'drumroll') {
      stopDrumrollSound();
      activeDrumrollSource = source;
      source.onended = () => {
        if (activeDrumrollSource === source) {
          activeDrumrollSource = null;
        }
        onEnded?.();
      };
    } else if (onEnded) {
      source.onended = onEnded;
    }
    source.start(0);
    return;
  }

  // Fallback HTMLAudio if buffer isn't decoded yet or AudioContext is suspended (never queue delayed WebAudio)
  const htmlEl = playFallbackHtmlAudio(key, onEnded);
  if (key === 'drumroll' && htmlEl) {
    stopDrumrollSound();
    activeDrumrollHtmlAudio = htmlEl;
    htmlEl.addEventListener(
      'ended',
      () => {
        if (activeDrumrollHtmlAudio === htmlEl) {
          activeDrumrollHtmlAudio = null;
        }
      },
      { once: true },
    );
  }
  void getDecodedBuffer(key, ctx);
}

export function playBuzzSound(): void {
  playSound('buzz');
}

export function playCorrectSound(): void {
  playSound('correct');
}

export function playIncorrectSound(): void {
  playSound('incorrect');
}

export function playDrumrollSound(onEnded?: () => void): void {
  playSound('drumroll', onEnded);
}

export function stopDrumrollSound(): void {
  if (activeDrumrollSource) {
    try {
      activeDrumrollSource.stop();
    } catch {
      // already stopped
    }
    activeDrumrollSource = null;
  }
  if (activeDrumrollHtmlAudio) {
    activeDrumrollHtmlAudio.pause();
    activeDrumrollHtmlAudio.currentTime = 0;
    activeDrumrollHtmlAudio = null;
  }
}

export function playVolumePreviewSound(): void {
  playBuzzSound();
}

// Start fetching MP3s immediately on client load
preloadQuizSounds();
