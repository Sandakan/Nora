import updateSongListeningData from '../core/updateSongListeningData';
import logger from '../logger';
import { setDiscordRpcActivity } from '../other/discordRPC';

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
}

const truncateText = (text: string, maxLength: number) =>
  text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;

/**
 * Tracks active listening sessions in Main using monotonic elapsed time, records LISTEN / SKIP /
 * SEEK analytics to PGlite, and owns unified Discord Rich Presence updates.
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
      passedFullListenRange: false
    };

    this.session = session;
    this.updateDiscordPresence(0);
  }

  onPlay(currentPositionSecs: number): void {
    if (!this.session) return;
    if (this.session.isPaused) {
      this.session.isPaused = false;
      this.session.lastPlayTimestampMs = performance.now();
    }
    this.updateDiscordPresence(currentPositionSecs);
  }

  onPause(currentPositionSecs: number): void {
    if (!this.session) return;
    this.commitElapsedTime();
    this.session.isPaused = true;
    this.session.lastPlayTimestampMs = null;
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
  }

  stopCurrentSession(isSongEnded = false): Promise<void> {
    const session = this.session;
    if (!session) return Promise.resolve();
    this.session = null;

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

    const albumName = songData.album?.name;
    const albumInfo = albumName && songData.year ? `${albumName} (${songData.year})` : albumName;

    const firstArtistWithArtwork = songData.artists?.find(
      (artist) => artist.onlineArtworkPaths?.picture_small
    );
    const artworkLink =
      firstArtistWithArtwork?.onlineArtworkPaths?.picture_xl ??
      firstArtistWithArtwork?.onlineArtworkPaths?.picture_medium ??
      firstArtistWithArtwork?.onlineArtworkPaths?.picture_small;

    const activity: DiscordActivity = {
      details: title,
      state: truncateText(albumInfo ? `${artists} • ${albumInfo}` : artists, 128),
      statusDisplayType: 1,
      largeImageKey: artworkLink ?? 'nora_logo',
      largeImageText: albumInfo ? truncateText(albumInfo, 128) : undefined,
      smallImageKey: artworkLink ?? 'song_artwork',
      smallImageText: firstArtistWithArtwork ? firstArtistWithArtwork.name : 'Playing a song',
      buttons: [
        {
          label: 'Nora on GitHub',
          url: 'https://github.com/Sandakan/Nora/'
        }
      ]
    };

    if (!isPaused && Number.isFinite(positionSecs) && session.duration > 0) {
      const now = Date.now();
      activity.startTimestamp = now - positionSecs * 1000;
      activity.endTimestamp = now + Math.max(0, session.duration - positionSecs) * 1000;
    }

    Promise.resolve(setDiscordRpcActivity(activity)).catch((error) => {
      logger.debug('Failed to update Discord RPC activity.', { error });
    });
  }
}
