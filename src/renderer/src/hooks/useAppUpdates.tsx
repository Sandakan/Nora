import { useCallback, useEffect } from 'react';

import { dispatch, store } from '../store/store';

/** Dependencies required by the useAppUpdates hook. */
export interface AppUpdatesDependencies {
  /** Function to show/hide prompt menu with content (kept optional for backwards compatibility) */
  changePromptMenuData?: (
    isVisible?: boolean,
    prompt?: React.ReactNode | null,
    className?: string
  ) => void;
  /** Whether the app is currently online */
  isOnline: boolean;
}

const UPDATE_CHECK_INTERVAL_MS = 1000 * 60 * 15;
const STARTUP_CHECK_DELAY_MS = 5000;

/**
 * Custom hook to synchronize application update state from the main process (`electron-updater`)
 * and schedule background update checks.
 */
export function useAppUpdates(dependencies: AppUpdatesDependencies) {
  const { isOnline } = dependencies;

  const updateAppUpdatesState = useCallback((state: AppUpdatesState) => {
    dispatch({ type: 'CHANGE_APP_UPDATES_DATA', data: state });
  }, []);

  const updateAppUpdateInfo = useCallback((info: AppUpdateStatus) => {
    dispatch({ type: 'CHANGE_APP_UPDATE_INFO', data: info });
  }, []);

  const checkForAppUpdates = useCallback(
    async (isManual = false): Promise<AppUpdateStatus> => {
      if (!navigator.onLine) {
        const offlineStatus: AppUpdateStatus = { state: 'NO_NETWORK_CONNECTION' };
        updateAppUpdateInfo(offlineStatus);
        return offlineStatus;
      }

      const status = await window.api.appUpdates.checkForUpdates({ isManual });
      updateAppUpdateInfo(status);
      return status;
    },
    [updateAppUpdateInfo]
  );

  useEffect(() => {
    const unsubscribe = window.api.appUpdates.onStatusChange((status) => {
      updateAppUpdateInfo(status);
    });

    void window.api.appUpdates
      .getStatus()
      .then((status) => {
        if (status) updateAppUpdateInfo(status);
        return undefined;
      })
      .catch((err) => {
        console.error('Failed to hydrate app update status:', err);
      });

    return () => {
      unsubscribe();
    };
  }, [updateAppUpdateInfo]);

  useEffect(() => {
    if (!isOnline) {
      const currentState = store.state.appUpdatesState;
      if (currentState !== 'DOWNLOADING' && currentState !== 'DOWNLOADED') {
        updateAppUpdatesState('NO_NETWORK_CONNECTION');
      }
      return undefined;
    }

    const timeoutId = setTimeout(() => {
      const currentState = store.state.appUpdatesState;
      if (
        currentState === 'UNKNOWN' ||
        currentState === 'ERROR' ||
        currentState === 'NO_NETWORK_CONNECTION'
      ) {
        void checkForAppUpdates(false);
      }
    }, STARTUP_CHECK_DELAY_MS);

    const intervalId = setInterval(() => {
      void checkForAppUpdates(false);
    }, UPDATE_CHECK_INTERVAL_MS);

    return () => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
    };
  }, [checkForAppUpdates, isOnline, updateAppUpdatesState]);

  return {
    updateAppUpdatesState,
    checkForAppUpdates
  };
}
