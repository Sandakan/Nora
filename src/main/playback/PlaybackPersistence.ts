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
import { saveUserEqualizerPreset, type EqualizerPresetPatch } from '../db/queries/userPreferences';
import logger from '../logger';

export interface HydratedPlaybackData {
  preferences: PlaybackPreferencesRow;
  session: PlaybackSessionRow;
  queue: PlaybackQueueRow;
}

interface PersistenceChannel<TPatch> {
  pending: TPatch | null;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: Promise<void> | null;
  persist: (patch: TPatch) => Promise<void>;
  errorLabel: string;
}

/**
 * Debounced write-behind persistence for playback_preferences, playback_session, playback_queue,
 * and user_equalizer_preset.
 */
export class PlaybackPersistence {
  private readonly prefsChannel: PersistenceChannel<PlaybackPreferencesPatch> = {
    pending: null,
    timer: null,
    inFlight: null,
    persist: (patch) => updatePlaybackPreferences(patch),
    errorLabel: 'Failed to persist playback_preferences'
  };

  private readonly sessionChannel: PersistenceChannel<PlaybackSessionPatch> = {
    pending: null,
    timer: null,
    inFlight: null,
    persist: (patch) => updatePlaybackSession(patch),
    errorLabel: 'Failed to persist playback_session'
  };

  private readonly queueChannel: PersistenceChannel<PlaybackQueuePatch> = {
    pending: null,
    timer: null,
    inFlight: null,
    persist: (patch) => updatePlaybackQueue(patch),
    errorLabel: 'Failed to persist playback_queue'
  };

  private readonly equalizerChannel: PersistenceChannel<EqualizerPresetPatch> = {
    pending: null,
    timer: null,
    inFlight: null,
    persist: (patch) => saveUserEqualizerPreset(patch),
    errorLabel: 'Failed to persist user_equalizer_preset'
  };

  async hydrate(): Promise<HydratedPlaybackData> {
    const [preferences, session, queue] = await Promise.all([
      getPlaybackPreferences(),
      getPlaybackSession(),
      getPlaybackQueue()
    ]);
    return { preferences, session, queue };
  }

  savePreferences(patch: PlaybackPreferencesPatch, debounceMs = 250): void {
    this.scheduleSave(this.prefsChannel, patch, debounceMs);
  }

  saveSession(patch: PlaybackSessionPatch, debounceMs = 2000): void {
    this.scheduleSave(this.sessionChannel, patch, debounceMs);
  }

  saveQueue(patch: PlaybackQueuePatch, debounceMs = 250): void {
    this.scheduleSave(this.queueChannel, patch, debounceMs);
  }

  saveEqualizer(patch: EqualizerPresetPatch, debounceMs = 250): void {
    this.scheduleSave(this.equalizerChannel, patch, debounceMs);
  }

  async flush(): Promise<void> {
    await Promise.all([
      this.flushChannel(this.prefsChannel),
      this.flushChannel(this.sessionChannel),
      this.flushChannel(this.queueChannel),
      this.flushChannel(this.equalizerChannel)
    ]);
  }

  dispose(): void {
    for (const channel of [
      this.prefsChannel,
      this.sessionChannel,
      this.queueChannel,
      this.equalizerChannel
    ]) {
      if (channel.timer) {
        clearTimeout(channel.timer);
        channel.timer = null;
      }
      channel.pending = null;
    }
  }

  private scheduleSave<TPatch>(
    channel: PersistenceChannel<TPatch>,
    patch: TPatch,
    debounceMs: number
  ): void {
    channel.pending = { ...channel.pending, ...patch };
    if (channel.timer) {
      clearTimeout(channel.timer);
      channel.timer = null;
    }
    if (debounceMs <= 0) {
      void this.flushChannel(channel);
      return;
    }
    channel.timer = setTimeout(() => {
      channel.timer = null;
      void this.flushChannel(channel);
    }, debounceMs);
  }

  private async flushChannel<TPatch>(channel: PersistenceChannel<TPatch>): Promise<void> {
    if (channel.timer) {
      clearTimeout(channel.timer);
      channel.timer = null;
    }

    while (channel.inFlight || channel.pending) {
      if (channel.inFlight) {
        await channel.inFlight;
      }

      const patch = channel.pending;
      if (!patch) continue;
      channel.pending = null;

      channel.inFlight = (async () => {
        try {
          await channel.persist(patch);
        } catch (err) {
          logger.error(channel.errorLabel, { error: String(err) });
        } finally {
          channel.inFlight = null;
        }
      })();

      await channel.inFlight;
    }
  }
}
