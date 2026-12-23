'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api/client';

export interface SidebarBadgeCounts {
  notifications?: number;
  pendingParentLinks?: number;
  classes?: number;
  [key: string]: number | undefined;
}

const CACHE_TTL_MS = 30_000;
const POLL_INTERVAL_MS = 120_000;

let cachedCounts: SidebarBadgeCounts = {};
let lastFetchedAt = 0;
let inFlightPromise: Promise<SidebarBadgeCounts> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<(counts: SidebarBadgeCounts) => void>();

function notifyListeners(counts: SidebarBadgeCounts) {
  listeners.forEach((listener) => listener(counts));
}

async function fetchSharedBadgeCounts(force = false): Promise<SidebarBadgeCounts> {
  if (!force && lastFetchedAt > 0 && Date.now() - lastFetchedAt < CACHE_TTL_MS) {
    return cachedCounts;
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    try {
      const res = await apiFetch('/api/sidebar/badge-counts');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.counts) {
          cachedCounts = data.counts;
          lastFetchedAt = Date.now();
          notifyListeners(cachedCounts);
        }
      }
    } catch {
      // Silently ignore background polling errors
    } finally {
      inFlightPromise = null;
    }
    return cachedCounts;
  })();

  return inFlightPromise;
}

export function resetSidebarBadgesStore() {
  cachedCounts = {};
  lastFetchedAt = 0;
  inFlightPromise = null;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  listeners.clear();
}

export function useSidebarBadges(enabled: boolean): SidebarBadgeCounts {
  const [counts, setCounts] = useState<SidebarBadgeCounts>(() => (enabled ? cachedCounts : {}));

  useEffect(() => {
    if (!enabled) return;

    const handleUpdate = (nextCounts: SidebarBadgeCounts) => {
      setCounts(nextCounts);
    };

    listeners.add(handleUpdate);
    void fetchSharedBadgeCounts(false);

    if (!pollTimer) {
      pollTimer = setInterval(() => {
        void fetchSharedBadgeCounts(true);
      }, POLL_INTERVAL_MS);
    }

    return () => {
      listeners.delete(handleUpdate);
      if (listeners.size === 0 && pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
  }, [enabled]);

  return enabled ? counts : {};
}
