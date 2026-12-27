import { version } from '../../../../package.json';
import type { ListenAdditionalInfo, ListenTrackMetadata } from '../../../types/listenbrainz_api';

export interface ListenMetadataInput {
  trackName: string;
  artistName: string;
  releaseName?: string | null;
  recordingMbid?: string | null;
  artistMbids?: string[] | null;
  releaseMbid?: string | null;
  isrc?: string | null;
  durationSecs?: number | null;
  durationMs?: number | null;
  trackNumber?: number | null;
  discNumber?: number | null;
}

export function buildListenTrackMetadata(input: ListenMetadataInput): ListenTrackMetadata {
  const additionalInfo: ListenAdditionalInfo = {
    media_player: 'Nora',
    media_player_version: version,
    submission_client: 'Nora',
    submission_client_version: version
  };

  if (input.recordingMbid) additionalInfo.recording_mbid = input.recordingMbid;
  if (input.artistMbids && input.artistMbids.length > 0) {
    additionalInfo.artist_mbids = input.artistMbids;
  }
  if (input.releaseMbid) additionalInfo.release_mbid = input.releaseMbid;
  if (input.isrc) additionalInfo.isrc = input.isrc;

  const durationMs =
    input.durationMs ??
    (input.durationSecs && input.durationSecs > 0
      ? Math.round(input.durationSecs * 1000)
      : undefined);
  if (durationMs && durationMs > 0) {
    additionalInfo.duration_ms = durationMs;
  }

  if (input.trackNumber && input.trackNumber > 0) {
    additionalInfo.tracknumber = input.trackNumber;
  }
  if (input.discNumber && input.discNumber > 0) {
    additionalInfo.discnumber = input.discNumber;
  }

  const metadata: ListenTrackMetadata = {
    artist_name: input.artistName,
    track_name: input.trackName,
    additional_info: additionalInfo
  };

  if (input.releaseName) {
    metadata.release_name = input.releaseName;
  }

  return metadata;
}

export function extractArtistNameFromAudioPlayerData(songData: AudioPlayerData): string {
  const joined = songData.artists
    ?.map((a) => a.name.trim())
    .filter(Boolean)
    .join(', ');
  return joined || 'Unknown Artist';
}
