export interface PlaybackStateSnapshot {
  isPlaying: boolean;
  isStalled: boolean;
  currentSong: AudioPlayerData | null;
  upNextSong: AudioPlayerData | null;
  isKnownSource: boolean;
  position: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  repeatMode: RepeatTypes;
  isShuffling: boolean;
  playbackRate: number;
  selectedAudioDevice: string;
}

export interface QueueStateSnapshot {
  songIds: number[];
  position: number;
  queueBeforeShuffle: number[] | null;
  metadata: PlayerQueueMetadata | null;
  length: number;
  currentSongId: number | null;
  nextSongId: number | null;
  previousSongId: number | null;
}

export interface PlaybackErrorEvent {
  code: string;
  message: string;
  songId?: number;
  fatal: boolean;
  consecutiveFailures: number;
}

export interface PlaybackPositionTick {
  position: number;
  timestampMs: number;
  isPlaying: boolean;
}
