import type { RouterHistory } from '@tanstack/react-router';

export interface NavigationHistorySnapshot {
  currentIndex: number;
  maxIndex: number;
  canGoBack: boolean;
  canGoForward: boolean;
}

export interface NavigationHistoryTracker {
  getSnapshot: () => NavigationHistorySnapshot;
  subscribe: (listener: () => void) => () => void;
  goBack: () => void;
  goForward: () => void;
  destroy: () => void;
}

const getHistoryIndex = (history: RouterHistory): number => {
  const index = history.location.state?.__TSR_index;
  return typeof index === 'number' && Number.isFinite(index) ? Math.max(0, index) : 0;
};

const createSnapshot = (currentIndex: number, maxIndex: number): NavigationHistorySnapshot => ({
  currentIndex,
  maxIndex,
  canGoBack: currentIndex > 0,
  canGoForward: currentIndex < maxIndex
});

/**
 * Tracks `currentIndex` and `maxIndex` on top of a TanStack Router history instance so `canGoBack`
 * and `canGoForward` stay reactive even with hash/browser history, which does not expose the
 * browser's internal forward stack length.
 */
export function createNavigationHistoryTracker(history: RouterHistory): NavigationHistoryTracker {
  let currentIndex = getHistoryIndex(history);
  let maxIndex = currentIndex;
  let snapshot = createSnapshot(currentIndex, maxIndex);
  const listeners = new Set<() => void>();

  const emitChange = () => {
    snapshot = createSnapshot(currentIndex, maxIndex);
    listeners.forEach((listener) => listener());
  };

  const unsubscribeHistory = history.subscribe(({ action }) => {
    const nextIndex = getHistoryIndex(history);
    const nextMaxIndex = action.type === 'PUSH' ? nextIndex : Math.max(maxIndex, nextIndex);

    if (nextIndex === currentIndex && nextMaxIndex === maxIndex) return;

    currentIndex = nextIndex;
    maxIndex = nextMaxIndex;
    emitChange();
  });

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    goBack: () => {
      if (snapshot.canGoBack) {
        history.back();
      }
    },
    goForward: () => {
      if (snapshot.canGoForward) {
        history.forward();
      }
    },
    destroy: () => {
      unsubscribeHistory();
      listeners.clear();
    }
  };
}

const trackersByHistory = new WeakMap<RouterHistory, NavigationHistoryTracker>();

export function getNavigationHistoryTracker(history: RouterHistory): NavigationHistoryTracker {
  const existing = trackersByHistory.get(history);
  if (existing) return existing;

  const tracker = createNavigationHistoryTracker(history);
  trackersByHistory.set(history, tracker);
  return tracker;
}
