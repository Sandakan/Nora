import { useEffect } from 'react';

import type PlaybackClient from '../other/playbackClient';

export interface AppLifecycleDependencies {
  audio: PlaybackClient;
  playSongFromUnknownSource: (audioPlayerData: AudioPlayerData, isStartPlay?: boolean) => void;
  windowManagement: {
    addSongTitleToTitleBar: () => void;
    resetTitleBarInfo: () => void;
  };
}

/**
 * Slimmed app lifecycle hook: initializes PlaybackClient from Main and updates window title bar on
 * play/pause.
 */
export function useAppLifecycle(dependencies: AppLifecycleDependencies): void {
  const { audio: player, playSongFromUnknownSource, windowManagement } = dependencies;

  useEffect(() => {
    player.initialize();

    // Check for startup songs (e.g., songs opened via OS file association)
    window.api.audioLibraryControls
      .checkForStartUpSongs()
      .then((startUpSongData) => {
        if (startUpSongData) {
          playSongFromUnknownSource(startUpSongData, true);
        }
        return undefined;
      })
      .catch((err) => console.error(err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    player.addEventListener('play', windowManagement.addSongTitleToTitleBar);
    player.addEventListener('pause', windowManagement.resetTitleBarInfo);

    return () => {
      player.removeEventListener('play', windowManagement.addSongTitleToTitleBar);
      player.removeEventListener('pause', windowManagement.resetTitleBarInfo);
    };
  }, [player, windowManagement]);
}
