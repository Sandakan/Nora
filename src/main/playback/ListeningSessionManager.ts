import updateSongListeningData from '../core/updateSongListeningData';
import logger from '../logger';
import { setDiscordRpcActivity } from '../other/discordRPC';
import scrobbleSong from '../other/lastFm/scrobbleSong';
import sendNowPlayingSongDataToLastFM from '../other/lastFm/sendNowPlayingSongDataToLastFM';

interface ActiveSession {
  songData: AudioPlayerData;
  duration: number;
  isKnownSource: boolean;
  chosenByUser: boolean;
  isPaused: boolean;
  playbackRate: number;
  accumulatedSecs: number;
  lastPlayTimestampMs: number | null;
  passedSkipRange: boolean;
  passedFullListenRange: boolean;
  passedScrobblingRange: boolean;
  startTimeSecs: number;
  nowPlayingTimer?: ReturnType<typeof setTimeout>;
  scrobbleTimer?: ReturnType<typeof setTimeout>;
}

const truncateText = (text: string, maxLength: number) =>
  text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;

/**
 * Tracks active listening sessions in Main using monotonic elapsed time, records LISTEN / SKIP /
 * SEEK analytics to PGlite, dispatches Last.fm Now Playing & Scrobbles, and owns unified Discord
 * Rich Presence updates.
 */
export class ListeningSessionManager {
  private session: ActiveSession | null = null;

  startSession(
    songData: AudioPlayerData,
    options: { isPlaying: boolean; playbackRate?: number; chosenByUser?: boolean }
  ): void {
    this.stopCurrentSession(false).catch((error) => {
      logger.debug('Failed to stop previous listening session.', { error });
    });

    const duration = Math.max(0, songData.duration || 0);
    const playbackRate = options.playbackRate ?? 1.0;
    const nowMs = performance.now();

    const session: ActiveSession = {
      songData,
      duration,
      isKnownSource: songData.isKnownSource,
      chosenByUser: options.chosenByUser ?? false,
      isPaused: !options.isPlaying,
      playbackRate,
      accumulatedSecs: 0,
      lastPlayTimestampMs: options.isPlaying ? nowMs : null,
      passedSkipRange: false,
      passedFullListenRange: false,
      passedScrobblingRange: false,
      startTimeSecs: Math.floor(Date.now() / 1000)
    };

    if (songData.isKnownSource) {
      session.nowPlayingTimer = setTimeout(() => {
        void sendNowPlayingSongDataToLastFM(songData.songId).catch((err) => {
          logger.debug('Failed to send Now Playing to LastFM', { error: String(err) });
        });
      }, 2500);
    }

    this.session = session;
    if (options.isPlaying) {
      this.scheduleScrobbleTimer();
    }
    this.updateDiscordPresence(0);
  }

  onPlay(currentPositionSecs: number): void {
    if (!this.session) return;
    if (this.session.isPaused) {
      this.session.isPaused = false;
      this.session.lastPlayTimestampMs = performance.now();
      this.scheduleScrobbleTimer();
    }
    this.updateDiscordPresence(currentPositionSecs);
  }

  onPause(currentPositionSecs: number): void {
    if (!this.session) return;
    this.commitElapsedTime();
    this.session.isPaused = true;
    this.session.lastPlayTimestampMs = null;
    this.clearScrobbleTimer();
    this.updateDiscordPresence(currentPositionSecs);
  }

  onSeek(positionSecs: number): void {
    if (!this.session) return;
    if (this.session.isKnownSource) {
      void updateSongListeningData(this.session.songData.songId, 'SEEK', positionSecs).catch(
        (err) => {
          logger.debug('Failed to record seek event', { error: String(err) });
        }
      );
    }
    this.updateDiscordPresence(positionSecs);
  }

  onRateChange(playbackRate: number): void {
    if (!this.session) return;
    this.commitElapsedTime();
    this.session.playbackRate = playbackRate;
    if (!this.session.isPaused) {
      this.scheduleScrobbleTimer();
    }
  }

  stopCurrentSession(isSongEnded = false): Promise<void> {
    const session = this.session;
    if (!session) return Promise.resolve();
    this.session = null;

    if (session.nowPlayingTimer) clearTimeout(session.nowPlayingTimer);
    if (session.scrobbleTimer) clearTimeout(session.scrobbleTimer);

    this.commitElapsedTimeFor(session);
    this.evaluateThresholds(session);

    const { songData, duration, isKnownSource, chosenByUser } = session;
    const elapsed = session.accumulatedSecs;

    if (isKnownSource && duration > 0) {
      if (session.passedSkipRange) {
        const rawRatio = elapsed / duration;
        const clampedRatio =
          session.passedFullListenRange && rawRatio > 0.99 ? 1 : Math.min(1, rawRatio);
        return updateSongListeningData(songData.songId, 'LISTEN', clampedRatio, chosenByUser).catch(
          (err) => {
            logger.error('Failed to record LISTEN event', { error: String(err) });
          }
        );
      } else if (!isSongEnded) {
        return updateSongListeningData(songData.songId, 'SKIP', 1).catch((err) => {
          logger.error('Failed to record SKIP event', { error: String(err) });
        });
      }
    }
    return Promise.resolve();
  }

  getAccumulatedSeconds(): number {
    if (!this.session) return 0;
    this.commitElapsedTime();
    return this.session.accumulatedSecs;
  }

  private commitElapsedTime(): void {
    if (!this.session) return;
    this.commitElapsedTimeFor(this.session);
  }

  private commitElapsedTimeFor(session: ActiveSession): void {
    if (!session.isPaused && session.lastPlayTimestampMs !== null) {
      const nowMs = performance.now();
      const deltaSecs = Math.max(0, (nowMs - session.lastPlayTimestampMs) / 1000);
      session.accumulatedSecs += deltaSecs * session.playbackRate;
      session.lastPlayTimestampMs = nowMs;
      this.evaluateThresholds(session);
    }
  }

  private evaluateThresholds(session: ActiveSession): void {
    const { duration, accumulatedSecs } = session;
    if (duration <= 0) return;

    if (!session.passedSkipRange && accumulatedSecs >= duration * 0.1) {
      session.passedSkipRange = true;
    }
    if (!session.passedFullListenRange && accumulatedSecs >= duration * 0.9) {
      session.passedFullListenRange = true;
    }
    if (
      session.isKnownSource &&
      duration > 30 &&
      !session.passedScrobblingRange &&
      accumulatedSecs >= duration * 0.5
    ) {
      session.passedScrobblingRange = true;
      void scrobbleSong(session.songData.songId, session.startTimeSecs).catch((err) => {
        logger.debug('Failed to scrobble song', { error: String(err) });
      });
    }
  }

  private clearScrobbleTimer(): void {
    if (this.session?.scrobbleTimer) {
      clearTimeout(this.session.scrobbleTimer);
      this.session.scrobbleTimer = undefined;
    }
  }

  private scheduleScrobbleTimer(): void {
    this.clearScrobbleTimer();
    const session = this.session;
    if (!session || session.isPaused || !session.isKnownSource || session.duration <= 30) {
      return;
    }
    if (session.passedScrobblingRange) return;

    const targetSecs = session.duration * 0.5;
    const remainingAudioSecs = Math.max(0, targetSecs - session.accumulatedSecs);
    const delayMs = Math.max(50, (remainingAudioSecs / Math.max(0.1, session.playbackRate)) * 1000);

    session.scrobbleTimer = setTimeout(() => {
      if (this.session === session) {
        this.commitElapsedTime();
      }
    }, delayMs);
  }

  private updateDiscordPresence(positionSecs: number): void {
    const session = this.session;
    if (!session) return;

    const { songData, isPaused } = session;
    const title = truncateText(songData.title || 'Untitled Song', 128);
    const artists = truncateText(
      songData.artists?.map((a) => a.name).join(', ') || 'Unknown Artist',
      128
    );

    const firstArtistWithArtwork = songData.artists?.find(
      (artist) => artist.onlineArtworkPaths?.picture_small
    );
    const artworkLink =
      firstArtistWithArtwork?.onlineArtworkPaths?.picture_xl ??
      firstArtistWithArtwork?.onlineArtworkPaths?.picture_medium ??
      firstArtistWithArtwork?.onlineArtworkPaths?.picture_small;

    const activity: DiscordActivity = {
      details: title,
      state: artists,
      assets: {
        large_image: artworkLink ?? 'nora_logo',
        small_image: artworkLink ?? 'song_artwork',
        small_text: firstArtistWithArtwork ? firstArtistWithArtwork.name : 'Playing a song'
      },
      buttons: [
        {
          label: 'Nora on GitHub',
          url: 'https://github.com/Sandakan/Nora/'
        }
      ]
    };

    if (!isPaused && Number.isFinite(positionSecs) && session.duration > 0) {
      const now = Date.now();
      activity.timestamps = {
        start: now - positionSecs * 1000,
        end: now + Math.max(0, session.duration - positionSecs) * 1000
      };
    }

    Promise.resolve(setDiscordRpcActivity(activity)).catch((error) => {
      logger.debug('Failed to update Discord RPC activity.', { error });
    });
  }
}
