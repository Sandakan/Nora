import { useCallback } from 'react';

import type PlaybackClient from '../other/playbackClient';
import updateSongReaction from '../other/updateSongReaction';
import { store } from '../store/store';

export function usePlaybackSettings(player: PlaybackClient) {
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

  const setCurrentSongReaction = useCallback(
    async (targetReaction: SongReaction, onlyChangeCurrentSongData = false): Promise<void> => {
      const { songId, reaction: currentReaction, isKnownSource } = store.state.currentSongData;
      if (!isKnownSource || !songId) return;

      try {
        const nextReaction = await updateSongReaction(
          songId,
          currentReaction,
          targetReaction,
          onlyChangeCurrentSongData
        );
        if (nextReaction) {
          await window.api.playback.updateCurrentSongReaction(nextReaction);
          if (nextReaction === 'disliked' && !onlyChangeCurrentSongData) {
            await window.api.playback.skipNextIfAvailable();
          }
        }
      } catch (err) {
        console.error(err);
      }
    },
    []
  );

  const toggleIsFavorite = useCallback(
    (isFavorite?: boolean, onlyChangeCurrentSongData = false) => {
      const targetReaction: SongReaction =
        typeof isFavorite === 'boolean'
          ? isFavorite
            ? 'liked'
            : 'neutral'
          : store.state.currentSongData.reaction === 'liked'
            ? 'neutral'
            : 'liked';
      setCurrentSongReaction(targetReaction, onlyChangeCurrentSongData);
    },
    [setCurrentSongReaction]
  );

  const toggleIsDisliked = useCallback(
    (isDisliked?: boolean, onlyChangeCurrentSongData = false) => {
      const targetReaction: SongReaction =
        typeof isDisliked === 'boolean'
          ? isDisliked
            ? 'disliked'
            : 'neutral'
          : store.state.currentSongData.reaction === 'disliked'
            ? 'neutral'
            : 'disliked';
      setCurrentSongReaction(targetReaction, onlyChangeCurrentSongData);
    },
    [setCurrentSongReaction]
  );

  const updateEqualizerOptions = useCallback(
    (options: Equalizer, presetName?: string) => {
      player.applyEqualizerSettings(options, presetName);
    },
    [player]
  );

  return {
    toggleRepeat,
    toggleMutedState,
    updateVolume,
    updateSongPosition,
    setCurrentSongReaction,
    toggleIsFavorite,
    toggleIsDisliked,
    updateEqualizerOptions
  };
}
