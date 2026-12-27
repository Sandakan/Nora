import PlaybackClient, { getPlaybackClient } from '../other/playbackClient';

export function getPlayer(): PlaybackClient {
  return getPlaybackClient();
}

export function useAudioPlayer(): PlaybackClient {
  return getPlaybackClient();
}
