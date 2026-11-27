import { useCallback, useEffect, useRef } from 'react';

import type PlaybackClient from '../other/playbackClient';
import toggleSongIsFavorite from '../other/toggleSongIsFavorite';
import { store } from '../store/store';
import storage from '../utils/localStorage';
import { useUserPreferences } from './useUserPreferences';

export function usePlaybackSettings(player: PlaybackClient) {
  const { equalizerPreset, saveEqualizerPreset } = useUserPreferences();
  const pendingPresetNameRef = useRef<string | undefined>(undefined);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPresetRef = useRef<Equalizer | null>(null);

  useEffect(() => {
    const bands = equalizerPreset?.frequencyBands;
    if (!bands || bands.length !== 10 || pendingPresetRef.current) return;

    const eq: Equalizer = {
      thirtyTwoHertzFilter: bands[0] ?? 0,
      sixtyFourHertzFilter: bands[1] ?? 0,
      hundredTwentyFiveHertzFilter: bands[2] ?? 0,
      twoHundredFiftyHertzFilter: bands[3] ?? 0,
      fiveHundredHertzFilter: bands[4] ?? 0,
      thousandHertzFilter: bands[5] ?? 0,
      twoThousandHertzFilter: bands[6] ?? 0,
      fourThousandHertzFilter: bands[7] ?? 0,
      eightThousandHertzFilter: bands[8] ?? 0,
      sixteenThousandHertzFilter: bands[9] ?? 0
    };

    storage.equalizerPreset.setEqualizerPreset(eq);
    player.applyEqualizerSettings(eq);
  }, [equalizerPreset, player]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        if (pendingPresetRef.current) {
          saveEqualizerPreset({
            ...pendingPresetRef.current,
            ...(pendingPresetNameRef.current ? { presetName: pendingPresetNameRef.current } : {})
          });
        }
      }
    };
  }, [saveEqualizerPreset]);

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
      storage.equalizerPreset.setEqualizerPreset(options);
      player.applyEqualizerSettings(options);

      pendingPresetRef.current = options;
      pendingPresetNameRef.current = presetName;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        saveEqualizerPreset({
          ...options,
          ...(presetName ? { presetName } : {})
        });
        pendingPresetNameRef.current = undefined;
        pendingPresetRef.current = null;
        debounceTimerRef.current = null;
      }, 350);
    },
    [saveEqualizerPreset, player]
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
