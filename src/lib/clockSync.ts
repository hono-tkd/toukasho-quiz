import { doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import type { Timestamp } from 'firebase/firestore';
import { db, getOrCreateClientId, TOURNAMENT_ID } from './firebase';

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

async function sampleOnceFromApi(): Promise<{ serverMs: number; perfNow: number; rttMs: number }> {
  const t0 = performance.now();
  const base = import.meta.env.BASE_URL || './';
  const res = await fetch(`${base}api/time`, { cache: 'no-store' });
  const t1 = performance.now();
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
  const rttMs = t1 - t0;
  return {
    serverMs: data.now + rttMs / 2,
    perfNow: t1,
    rttMs,
  };
}

async function sampleOnceFromFirestore(): Promise<{ serverMs: number; perfNow: number; rttMs: number }> {
  const clientId = getOrCreateClientId();
  const ref = doc(db, 'tournaments', TOURNAMENT_ID, 'clock', clientId);
  const t0 = performance.now();
  await setDoc(ref, {
    uid: clientId,
    updatedAt: serverTimestamp(),
  });
  const snap = await getDocFromServer(ref);
  const t1 = performance.now();
  const ts = snap.data()?.updatedAt as Timestamp | undefined;
  if (!ts) {
    throw new Error('Missing server timestamp');
  }
  const rttMs = t1 - t0;
  return {
    serverMs: ts.toMillis() + rttMs / 2,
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
