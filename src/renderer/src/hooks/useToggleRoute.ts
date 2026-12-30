import { useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback } from 'react';

import { useNavigationHistory } from './useNavigationHistory';

type ToggleRoutePath =
  | '/main-player/lyrics'
  | '/main-player/queue'
  | '/mini-player'
  | '/fullscreen-player';

export function useToggleRoute(targetRoute: ToggleRoutePath) {
  const { navigate } = useRouter();
  const { canGoBack, goBack } = useNavigationHistory();
  const isActive = useRouterState({
    select: (state) => state.location.pathname.startsWith(targetRoute)
  });

  const goBackOrHome = useCallback(() => {
    if (canGoBack) {
      goBack();
    } else {
      navigate({ to: '/main-player/home' });
    }
  }, [canGoBack, goBack, navigate]);

  const toggleRoute = useCallback(() => {
    if (!isActive) {
      navigate({ to: targetRoute });
    } else {
      goBackOrHome();
    }
  }, [goBackOrHome, isActive, navigate, targetRoute]);

  return { isActive, toggleRoute, goBackOrHome };
}
