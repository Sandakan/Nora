import { getPlaybackClient, type QueueClient } from '../other/playbackClient';

export function usePlayerQueue(): QueueClient {
  return getPlaybackClient().queue;
}
