// ? BASE IMPORTS
import { lazy, useCallback, useMemo, useRef } from 'react';

import './assets/styles/styles.css';
import 'material-symbols/rounded.css';
// ? MAIN APP COMPONENTS
import ErrorBoundary from './components/ErrorBoundary';
// ? CONTEXTS
import { AppUpdateContext, type AppUpdateContextType } from './contexts/AppUpdateContext';
// import { SongPositionContext } from './contexts/SongPositionContext';
import { useAppLifecycle } from './hooks/useAppLifecycle';
import { useAppUpdates } from './hooks/useAppUpdates';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useContextMenu } from './hooks/useContextMenu';
import { useDataSync } from './hooks/useDataSync';
import { useDynamicTheme } from './hooks/useDynamicTheme';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useMultiSelection } from './hooks/useMultiSelection';
// ? HOOKS
import useNetworkConnectivity from './hooks/useNetworkConnectivity';
import { useNotifications } from './hooks/useNotifications';
import { usePlaybackErrors } from './hooks/usePlaybackErrors';
import { usePlaybackSettings } from './hooks/usePlaybackSettings';
import { usePlayerControl } from './hooks/usePlayerControl';
import { usePlayerNavigation } from './hooks/usePlayerNavigation';
import { usePromptMenu } from './hooks/usePromptMenu';
import { useQueueManagement } from './hooks/useQueueManagement';
import { useUpNextPopup } from './hooks/useUpNextPopup';
import { useUserPreferences } from './hooks/useUserPreferences';
import { useWindowManagement } from './hooks/useWindowManagement';

// ? PROMPTS
const SongUnplayableErrorPrompt = lazy(() => import('./components/SongUnplayableErrorPrompt'));

// ? SCREENS

// import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';
import { Outlet } from '@tanstack/react-router';

// ? UTILS
import { dispatch, store } from './store/store';
import log from './utils/log';

// ? / / / / / / /  PLAYER DEFAULT OPTIONS / / / / / / / / / / / / / /
// player.addEventListener('player/trackchange', (e) => {
//   if ('detail' in e) {
//     console.log(`player track changed to ${(e as DetailAvailableEvent<string>).detail}.`);
//   }
// });
// / / / / / / / /

const updateNetworkStatus = () => window.api.settingsHelpers.networkStatusChange(navigator.onLine);

updateNetworkStatus();
window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);

/**
 * Root application component that bootstraps the audio player/queue, initializes app-wide hooks and
 * integrations, and provides update/context values to the UI tree.
 *
 * Initializes the queue singleton, audio player and queue wiring, playback/error handling, window
 * and queue management, media session and OS integrations, keyboard shortcuts, app lifecycle, and
 * other global hooks (network, theme, notifications, preferences, data sync). Wraps the routed UI
 * in an ErrorBoundary and supplies AppUpdateContext to descendants.
 *
 * @returns The top-level React element containing the application UI and providers
 */

export default function App() {
  // ? INITIALIZE PLAYER AND QUEUE (thin IPC client adapters)
  const player = useAudioPlayer();

  // const [content, dispatch] = useReducer(reducer, DEFAULT_REDUCER_DATA);
  // // Had to use a Ref in parallel with the Reducer to avoid an issue that happens when using content.* not giving the intended data in useCallback functions even though it was added as a dependency of that function.
  // const contentRef = useRef(DEFAULT_REDUCER_DATA);

  const AppRef = useRef(null as HTMLDivElement | null);
  // const storeRef = useRef<AppReducer>(undefined);

  const { isOnline } = useNetworkConnectivity();

  // ? INITIALIZE NOTIFICATIONS
  // Notifications hook handles adding/updating notifications and IPC messages from main
  const { addNewNotifications, updateNotifications } = useNotifications();

  // ? INITIALIZE DYNAMIC THEME
  // Dynamic theme hook handles theme generation from song palettes and background images
  // Theme is automatically applied/removed based on preferences and song data
  const { updateBodyBackgroundImage } = useDynamicTheme();

  // ? INITIALIZE MULTI-SELECTION
  // Multi-selection hook handles selecting multiple items for batch operations
  const { updateMultipleSelections, toggleMultipleSelections } = useMultiSelection();

  // ? INITIALIZE PROMPT MENU
  // Prompt menu hook handles modal dialogs, error messages, and overlay content
  const { changePromptMenuData, updatePromptMenuHistoryIndex } = usePromptMenu();

  // ? INITIALIZE CONTEXT MENU
  // Context menu hook handles right-click menu state and visibility
  // Note: Global click listener is now handled automatically inside the hook
  const { updateContextMenuData } = useContextMenu();

  // ? INITIALIZE USER PREFERENCES
  // User preferences hook loads keyboard shortcuts, equalizer preset, and ignored items from database
  useUserPreferences();

  // ? INITIALIZE KEYBOARD SHORTCUTS
  // Keyboard shortcuts hook handles all keyboard shortcuts and their actions
  // Will be initialized after all other dependencies are defined
  // Note: Hook call moved to after all callbacks are defined due to dependencies

  // ? INITIALIZE DATA SYNC
  // Data sync hook handles IPC data update events and query cache invalidation
  useDataSync();

  // ? INITIALIZE PLAYBACK ERRORS
  // Playback errors hook subscribes to Main PlaybackService error events
  const skipForwardRef = useRef<(() => void) | undefined>(undefined);
  usePlaybackErrors(player, changePromptMenuData, skipForwardRef);

  // ? INITIALIZE PLAYBACK SETTINGS
  // Playback settings hook handles repeat, volume, mute, position, favorites, and equalizer
  const {
    toggleRepeat,
    toggleMutedState,
    updateVolume,
    updateSongPosition,
    setCurrentSongReaction,
    toggleIsFavorite,
    toggleIsDisliked,
    updateEqualizerOptions
  } = usePlaybackSettings(player);

  // ? INITIALIZE PLAYER CONTROL
  const {
    toggleSongPlayback,
    playSong,
    playSongFromUnknownSource,
    updateCurrentSongData,
    clearAudioPlayerData,
    updateCurrentSongPlaybackState
  } = usePlayerControl(player, changePromptMenuData, addNewNotifications);

  // ? INITIALIZE PLAYER NAVIGATION
  const { changeQueueCurrentSongIndex, handleSkipBackwardClick, handleSkipForwardClick } =
    usePlayerNavigation();
  skipForwardRef.current = handleSkipForwardClick;

  // ? UP NEXT POPUP TRIGGER
  const { registerUpNextPopupFn, showUpNextSongPopup } = useUpNextPopup();
  // ? INITIALIZE APP UPDATES
  // App updates hook handles checking for updates and showing release notes
  const { updateAppUpdatesState } = useAppUpdates({
    changePromptMenuData,
    isOnline
  });

  const fetchSongFromUnknownSource = useCallback(
    (songPath: string) => {
      window.api.unknownSource
        .getSongFromUnknownSource(songPath)
        .then((res) => playSongFromUnknownSource(res, true))
        .catch((err) => {
          console.error(err);
          changePromptMenuData(true, <SongUnplayableErrorPrompt err={err} />);
        });
    },
    [playSongFromUnknownSource, changePromptMenuData]
  );

  const importPlaylistFromPath = useCallback(async (playlistPath: string) => {
    try {
      const res = await window.api.playlistsData.importPlaylistFromPath(playlistPath);
      if (res && !res.success) {
        log('Failed to import playlist from path', { code: res.code, playlistPath }, 'ERROR');
      }
    } catch (err) {
      log('Failed to import playlist from path', { err, playlistPath }, 'ERROR');
    }
  }, []);

  // ? INITIALIZE WINDOW MANAGEMENT
  // Window management hook handles blur/focus, fullscreen, drag-and-drop, and title bar updates
  const windowManagement = useWindowManagement(AppRef, {
    changePromptMenuData,
    fetchSongFromUnknownSource,
    importPlaylistFromPath
  });

  // ? INITIALIZE QUEUE MANAGEMENT
  // Queue management hook handles queue creation, updates, and shuffle operations
  const {
    createQueue,
    updateQueueData,
    toggleQueueShuffle,
    toggleShuffling,
    changeUpNextSongData
  } = useQueueManagement();

  const updatePlayerType = useCallback((type: PlayerTypes) => {
    if (store.state.playerType !== type) {
      dispatch({ type: 'UPDATE_PLAYER_TYPE', data: type });
    }
  }, []);

  // Set up keyboard shortcuts with all required dependencies
  useKeyboardShortcuts({
    toggleSongPlayback,
    toggleMutedState,
    handleSkipForwardClick,
    handleSkipBackwardClick,
    updateVolume,
    toggleShuffling,
    toggleRepeat,
    toggleIsFavorite,
    toggleIsDisliked,
    addNewNotifications,
    updatePlayerType,
    toggleMultipleSelections,
    changePromptMenuData
  });

  // Initialize app lifecycle (startup, playback/queue initialization, event listeners)
  // Must be called after all dependencies are defined
  // This hook now manages all player event listeners, IPC controls, and lifecycle events
  useAppLifecycle({
    audio: player,
    playSongFromUnknownSource,
    windowManagement
  });

  const appUpdateContextValues = useMemo<AppUpdateContextType>(() => {
    const contextValue: AppUpdateContextType = {
      updateCurrentSongData,
      updateContextMenuData,
      changePromptMenuData,
      changeUpNextSongData,
      updatePromptMenuHistoryIndex,
      playSong,
      addNewNotifications,
      updateNotifications,
      createQueue,
      changeQueueCurrentSongIndex,
      updateCurrentSongPlaybackState,
      updatePlayerType,
      handleSkipBackwardClick,
      handleSkipForwardClick,
      showUpNextSongPopup,
      registerUpNextPopupFn,
      updateSongPosition,
      updateVolume,
      toggleMutedState,
      toggleRepeat,
      toggleShuffling,
      toggleQueueShuffle,
      setCurrentSongReaction,
      toggleIsFavorite,
      toggleIsDisliked,
      toggleSongPlayback,
      updateQueueData,
      clearAudioPlayerData,
      updateBodyBackgroundImage,
      updateMultipleSelections,
      toggleMultipleSelections,
      updateAppUpdatesState,
      updateEqualizerOptions
    };
    return contextValue;
  }, [
    updateCurrentSongData,
    updateContextMenuData,
    changePromptMenuData,
    changeUpNextSongData,
    updatePromptMenuHistoryIndex,
    playSong,
    addNewNotifications,
    updateNotifications,
    createQueue,
    changeQueueCurrentSongIndex,
    updateCurrentSongPlaybackState,
    updatePlayerType,
    handleSkipBackwardClick,
    handleSkipForwardClick,
    showUpNextSongPopup,
    registerUpNextPopupFn,
    updateSongPosition,
    updateVolume,
    toggleMutedState,
    toggleRepeat,
    toggleShuffling,
    toggleQueueShuffle,
    setCurrentSongReaction,
    toggleIsFavorite,
    toggleIsDisliked,
    toggleSongPlayback,
    updateQueueData,
    clearAudioPlayerData,
    updateBodyBackgroundImage,
    updateMultipleSelections,
    toggleMultipleSelections,
    updateAppUpdatesState,
    updateEqualizerOptions
  ]);

  return (
    <ErrorBoundary>
      <AppUpdateContext.Provider value={appUpdateContextValues}>
        <div
          className="main-app bg-background-color-1 dark:bg-dark-background-color-1 relative h-screen! min-h-screen w-full overflow-hidden"
          ref={AppRef}
          onDragEnter={windowManagement.addSongDropPlaceholder}
          onDragLeave={windowManagement.removeSongDropPlaceholder}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={windowManagement.onSongDrop}
        >
          <Outlet />
        </div>
      </AppUpdateContext.Provider>
      {/* <TanStackRouterDevtools position="bottom-right" /> */}
    </ErrorBoundary>
  );
}
