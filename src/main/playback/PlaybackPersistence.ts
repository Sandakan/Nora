import {
  getPlaybackPreferences,
  getPlaybackQueue,
  getPlaybackSession,
  updatePlaybackPreferences,
  updatePlaybackQueue,
  updatePlaybackSession,
  type PlaybackPreferencesPatch,
  type PlaybackPreferencesRow,
  type PlaybackQueuePatch,
  type PlaybackQueueRow,
  type PlaybackSessionPatch,
  type PlaybackSessionRow
} from '../db/queries/playback';
import logger from '../logger';

export interface HydratedPlaybackData {
  preferences: PlaybackPreferencesRow;
  session: PlaybackSessionRow;
  queue: PlaybackQueueRow;
}

/**
 * Debounced write-behind persistence for playback_preferences, playback_session, and
 * playback_queue.
 */
export class PlaybackPersistence {
  private pendingPrefs: PlaybackPreferencesPatch | null = null;
  private prefsTimer: ReturnType<typeof setTimeout> | null = null;

  private pendingSession: PlaybackSessionPatch | null = null;
  private sessionTimer: ReturnType<typeof setTimeout> | null = null;

  private pendingQueue: PlaybackQueuePatch | null = null;
  private queueTimer: ReturnType<typeof setTimeout> | null = null;

  async hydrate(): Promise<HydratedPlaybackData> {
    const [preferences, session, queue] = await Promise.all([
      getPlaybackPreferences(),
      getPlaybackSession(),
      getPlaybackQueue()
    ]);
    return { preferences, session, queue };
  }

  savePreferences(patch: PlaybackPreferencesPatch, debounceMs = 250): void {
    this.pendingPrefs = { ...this.pendingPrefs, ...patch };
    if (this.prefsTimer) clearTimeout(this.prefsTimer);
    if (debounceMs <= 0) {
      void this.flushPreferences();
      return;
    }
    this.prefsTimer = setTimeout(() => {
      void this.flushPreferences();
    }, debounceMs);
  }

  saveSession(patch: PlaybackSessionPatch, debounceMs = 2000): void {
    this.pendingSession = { ...this.pendingSession, ...patch };
    if (this.sessionTimer) clearTimeout(this.sessionTimer);
    if (debounceMs <= 0) {
      void this.flushSession();
      return;
    }
    this.sessionTimer = setTimeout(() => {
      void this.flushSession();
    }, debounceMs);
  }

  saveQueue(patch: PlaybackQueuePatch, debounceMs = 250): void {
    this.pendingQueue = { ...this.pendingQueue, ...patch };
    if (this.queueTimer) clearTimeout(this.queueTimer);
    if (debounceMs <= 0) {
      void this.flushQueue();
      return;
    }
    this.queueTimer = setTimeout(() => {
      void this.flushQueue();
    }, debounceMs);
  }

  async flush(): Promise<void> {
    await Promise.all([this.flushPreferences(), this.flushSession(), this.flushQueue()]);
  }

  private async flushPreferences(): Promise<void> {
    if (this.prefsTimer) {
      clearTimeout(this.prefsTimer);
      this.prefsTimer = null;
    }
    const patch = this.pendingPrefs;
    if (!patch) return;
    this.pendingPrefs = null;
    try {
      await updatePlaybackPreferences(patch);
    } catch (err) {
      logger.error('Failed to persist playback_preferences', { error: String(err) });
    }
  }

  private async flushSession(): Promise<void> {
    if (this.sessionTimer) {
      clearTimeout(this.sessionTimer);
      this.sessionTimer = null;
    }
    const patch = this.pendingSession;
    if (!patch) return;
    this.pendingSession = null;
    try {
      await updatePlaybackSession(patch);
    } catch (err) {
      logger.error('Failed to persist playback_session', { error: String(err) });
    }
  }

  private async flushQueue(): Promise<void> {
    if (this.queueTimer) {
      clearTimeout(this.queueTimer);
      this.queueTimer = null;
    }
    const patch = this.pendingQueue;
    if (!patch) return;
    this.pendingQueue = null;
    try {
      await updatePlaybackQueue(patch);
    } catch (err) {
      logger.error('Failed to persist playback_queue', { error: String(err) });
    }
  }
}
