import { useCallback } from 'react';

import { dispatch, store } from '../store/store';

export function useQueueManagement() {
  const toggleShuffling = useCallback((isShuffling?: boolean) => {
    void window.api.playback.toggleShuffle(isShuffling);
  }, []);

  const createQueue = useCallback(
    (
      newQueue: number[],
      queueType: QueueTypes,
      isShuffleQueue = store.state.player.isShuffling,
      queueId?: string | number,
      startPlaying = false
    ) => {
      void window.api.playback.createQueue(
        newQueue,
        queueType,
        isShuffleQueue,
        queueId,
        startPlaying
      );
    },
    []
  );

  const toggleQueueShuffle = useCallback(() => {
    void window.api.playback.toggleShuffle();
  }, []);

  const updateQueueData = useCallback(
    (
      currentSongIndex?: number | null,
      newQueue?: number[],
      isShuffleQueue = false,
      playCurrentSongIndex = true
    ) => {
      if (newQueue) {
        void window.api.playback.createQueue(
          newQueue,
          'songs',
          isShuffleQueue,
          undefined,
          playCurrentSongIndex
        );
      } else if (typeof currentSongIndex === 'number') {
        void window.api.playback.jumpToQueueIndex(currentSongIndex, playCurrentSongIndex);
      }
    },
    []
  );

  const changeUpNextSongData = useCallback((upNextSongData?: AudioPlayerData) => {
    dispatch({ type: 'UP_NEXT_SONG_DATA_CHANGE', data: upNextSongData });
  }, []);

  return {
    createQueue,
    updateQueueData,
    toggleQueueShuffle,
    toggleShuffling,
    changeUpNextSongData
  };
}
