import { getNavigationHistoryTracker } from '@renderer/other/navigationHistory';
import { useRouter } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';

export function useNavigationHistory() {
  const { history } = useRouter();
  const tracker = getNavigationHistoryTracker(history);
  const snapshot = useSyncExternalStore(tracker.subscribe, tracker.getSnapshot);

  return {
    ...snapshot,
    goBack: tracker.goBack,
    goForward: tracker.goForward
  };
}
