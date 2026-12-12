interface ClockAnchor {
  baseServerMs: number;
  basePerfNow: number;
  rttMs: number;
  synced: boolean;
}

let anchor: ClockAnchor = {
  baseServerMs: Date.now(),
  basePerfNow: typeof performance !== 'undefined' ? performance.now() : 0,
  rttMs: 0,
  synced: false,
};

let syncingPromise: Promise<ClockAnchor> | null = null;

async function sampleOnce(): Promise<{ serverMs: number; perfNow: number; rttMs: number }> {
  const t0 = performance.now();
  const res = await fetch('/api/time', { cache: 'no-store' });
  const t1 = performance.now();
  if (!res.ok) {
    throw new Error(`Time sync failed: ${res.status}`);
  }
  const data = (await res.json()) as { now: number };
  const rttMs = t1 - t0;
  return {
    serverMs: data.now + rttMs / 2,
    perfNow: t1,
    rttMs,
  };
}

export async function syncServerClock(): Promise<ClockAnchor> {
  if (syncingPromise) return syncingPromise;

  syncingPromise = (async () => {
    try {
      const samples: Array<{ serverMs: number; perfNow: number; rttMs: number }> = [];
      for (let i = 0; i < 3; i++) {
        try {
          const s = await sampleOnce();
          samples.push(s);
        } catch {
          // Ignore single sample hiccup
        }
      }

      if (samples.length > 0) {
        samples.sort((a, b) => a.rttMs - b.rttMs);
        const best = samples[0];
        anchor = {
          baseServerMs: best.serverMs,
          basePerfNow: best.perfNow,
          rttMs: Math.round(best.rttMs),
          synced: true,
        };
      }
    } finally {
      syncingPromise = null;
    }
    return anchor;
  })();

  return syncingPromise;
}

export function getSyncedNowMs(): number {
  if (!anchor.synced || typeof performance === 'undefined') {
    return Date.now();
  }
  return Math.round(anchor.baseServerMs + (performance.now() - anchor.basePerfNow));
}

export function getClockSyncState(): ClockAnchor {
  return anchor;
}
