import { useCallback, useRef } from 'react';

import type PlaybackClient from '../other/playbackClient';
import toggleSongIsFavorite from '../other/toggleSongIsFavorite';
import { store } from '../store/store';

export function usePlaybackSettings(player: PlaybackClient) {
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleRepeat = useCallback((newState?: RepeatTypes) => {
    void window.api.playback.setRepeatMode(newState);
  }, []);

  const toggleMutedState = useCallback((isMute?: boolean) => {
    void window.api.playback.toggleMute(isMute);
  }, []);

  const updateVolume = useCallback((volume: number) => {
    void window.api.playback.setVolume(volume);
  }, []);

  const updateSongPosition = useCallback(
    (position: number) => {
      const dur = player.duration;
      if (position >= 0 && (Number.isNaN(dur) || dur === 0 || position <= dur)) {
        player.currentTime = position;
      }
    },
    [player]
  );

  const toggleIsFavorite = useCallback(
    (isFavorite?: boolean, onlyChangeCurrentSongData = false) => {
      toggleSongIsFavorite(
        store.state.currentSongData.songId,
        store.state.currentSongData.isAFavorite,
        isFavorite,
        onlyChangeCurrentSongData
      )
        .then((newFavorite) => {
          if (typeof newFavorite === 'boolean') {
            return window.api.playback.updateCurrentSongFavorite(newFavorite);
          }
          return undefined;
        })
        .catch((err) => console.error(err));
    },
    []
  );

  const updateEqualizerOptions = useCallback(
    (options: Equalizer, presetName?: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        player.applyEqualizerSettings(options, presetName);
        debounceTimerRef.current = null;
      }, 150);
    },
    [player]
  );

  return {
    toggleRepeat,
    toggleMutedState,
    updateVolume,
    updateSongPosition,
    toggleIsFavorite,
    updateEqualizerOptions
  };
}
