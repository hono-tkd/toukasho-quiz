import { doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import type { Timestamp } from 'firebase/firestore';
import { db, getOrCreateClientId, TOURNAMENT_ID } from './firebase';

interface ClockAnchor {
  offsetMs: number;
  rttMs: number;
  synced: boolean;
}

let anchor: ClockAnchor = {
  offsetMs: 0,
  rttMs: 0,
  synced: false,
};

let syncingPromise: Promise<ClockAnchor> | null = null;

async function sampleOnceFromApi(): Promise<{ offsetMs: number; rttMs: number }> {
  const perf0 = performance.now();
  const base = import.meta.env.BASE_URL || './';
  const res = await fetch(`${base}api/time`, { cache: 'no-store' });
  const perf1 = performance.now();
  const localNow = Date.now();
  if (!res.ok) {
    throw new Error(`Time sync failed: ${res.status}`);
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Non-JSON response from /api/time');
  }
  const data = (await res.json()) as { now: number };
  if (typeof data.now !== 'number') {
    throw new Error('Invalid time payload');
  }
  const rttMs = perf1 - perf0;
  const estimatedServerNow = data.now + rttMs / 2;
  return {
    offsetMs: estimatedServerNow - localNow,
    rttMs,
  };
}

async function sampleOnceFromFirestore(): Promise<{ offsetMs: number; rttMs: number }> {
  const clientId = getOrCreateClientId();
  const ref = doc(db, 'tournaments', TOURNAMENT_ID, 'clock', clientId);
  const perf0 = performance.now();
  await setDoc(ref, {
    uid: clientId,
    updatedAt: serverTimestamp(),
  });
  const snap = await getDocFromServer(ref);
  const perf1 = performance.now();
  const localNow = Date.now();
  const ts = snap.data()?.updatedAt as Timestamp | undefined;
  if (!ts) {
    throw new Error('Missing server timestamp');
  }
  const rttMs = perf1 - perf0;
  const estimatedServerNow = ts.toMillis() + rttMs / 2;
  return {
    offsetMs: estimatedServerNow - localNow,
    rttMs,
  };
}

export async function syncServerClock(): Promise<ClockAnchor> {
  if (syncingPromise) return syncingPromise;

  syncingPromise = (async () => {
    try {
      const samples: Array<{ offsetMs: number; rttMs: number }> = [];
      for (let i = 0; i < 3; i++) {
        try {
          const s = await sampleOnceFromApi();
          samples.push(s);
        } catch {
          // /api/time unavailable (e.g. static GitHub Pages)
        }
      }

      if (samples.length === 0) {
        try {
          const fsSample = await sampleOnceFromFirestore();
          samples.push(fsSample);
        } catch {
          // Ignore offline / transient failure
        }
      }

      if (samples.length > 0) {
        samples.sort((a, b) => a.rttMs - b.rttMs);
        const best = samples[0];
        anchor = {
          offsetMs: best.offsetMs,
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

/**
 * Uses Date.now() + calibrated offsetMs rather than performance.now()
 * so mobile iOS/iPadOS sleep never freezes the clock anchor.
 */
export function getSyncedNowMs(): number {
  if (!anchor.synced) {
    return Date.now();
  }
  return Math.round(Date.now() + anchor.offsetMs);
}

export function getClockSyncState(): ClockAnchor {
  return anchor;
}
