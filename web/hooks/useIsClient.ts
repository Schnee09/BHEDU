'use client';

import { useSyncExternalStore } from 'react';

const subscribeToClientRuntime = () => () => {};

/**
 * Reports whether React has hydrated on the client without scheduling an
 * additional effect-driven render. Useful for browser-only chart libraries.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribeToClientRuntime,
    () => true,
    () => false
  );
}
