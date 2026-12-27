import { PlaybackService } from './PlaybackService';

export const playbackService = new PlaybackService();

export { QueueManager } from './QueueManager';
export { ListeningSessionManager } from './ListeningSessionManager';
export { PlaybackPersistence } from './PlaybackPersistence';
export { PlaybackService } from './PlaybackService';
export type {
  PlaybackErrorEvent,
  PlaybackPositionTick,
  PlaybackStateSnapshot,
  QueueStateSnapshot
} from './types';
