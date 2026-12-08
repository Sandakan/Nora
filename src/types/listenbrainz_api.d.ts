// Types aligned with the ListenBrainz OpenAPI 3 specification
// https://rain0r.github.io/listenbrainz-openapi/openapi.yaml

export type ListenType = 'single' | 'playing_now' | 'import';

export interface ValidateTokenResponse {
  code: number;
  message: string;
  valid: boolean;
  user_name?: string;
}

export interface ListenAdditionalInfo {
  recording_mbid?: string;
  artist_mbids?: string[];
  release_mbid?: string;
  release_group_mbid?: string;
  isrc?: string;
  duration_ms?: number;
  tracknumber?: number;
  discnumber?: number;
  media_player?: string;
  media_player_version?: string;
  submission_client?: string;
  submission_client_version?: string;
  [key: string]: unknown;
}

export interface ListenTrackMetadata {
  artist_name: string;
  track_name: string;
  release_name?: string;
  additional_info?: ListenAdditionalInfo;
}

export interface ListenPayloadItem {
  listened_at?: number;
  track_metadata: ListenTrackMetadata;
}

export interface SubmitListensRequest {
  listen_type: ListenType;
  payload: ListenPayloadItem[];
}

export interface RecordingFeedbackRequest {
  recording_mbid?: string;
  recording_msid?: string;
  score: 1 | 0 | -1;
}

export interface MetadataLookupResponse {
  artist_credit_name?: string;
  artist_mbids?: string[];
  recording_mbid?: string;
  recording_name?: string;
  release_mbid?: string;
  release_name?: string;
}

export interface ListenBrainzTagItem {
  tag: string;
  count: number;
  genre_mbid?: string;
}

export interface RecordingMetadataEntry {
  recording?: {
    name: string;
    length?: number;
  };
  artist?: {
    name: string;
    artist_credit_id?: number;
    artists?: Array<{
      artist_mbid: string;
      name: string;
      join_phrase?: string;
    }>;
  };
  release?: {
    mbid: string;
    name: string;
    release_group_mbid?: string;
  };
  tag?: {
    recording?: ListenBrainzTagItem[];
    artist?: ListenBrainzTagItem[];
    release_group?: ListenBrainzTagItem[];
  };
}

export type RecordingMetadataResponse = Record<string, RecordingMetadataEntry>;

export interface ArtistMetadataEntry {
  artist_mbid: string;
  name: string;
  type?: string;
  area?: string;
  tag?: {
    artist?: ListenBrainzTagItem[];
  };
}

export type ArtistMetadataResponse = ArtistMetadataEntry[];

export interface ReleaseGroupMetadataEntry {
  release_group_mbid?: string;
  name?: string;
  type?: string;
  tag?: {
    release_group?: ListenBrainzTagItem[];
    artist?: ListenBrainzTagItem[];
  };
}

export type ReleaseGroupMetadataResponse = Record<string, ReleaseGroupMetadataEntry>;

export interface PopularityRecordingItem {
  recording_mbid: string;
  total_listen_count: number;
  total_user_count: number;
}

export interface PopularityArtistItem {
  artist_mbid: string;
  total_listen_count: number;
  total_user_count: number;
}

export interface PopularityReleaseGroupItem {
  release_group_mbid: string;
  total_listen_count: number;
  total_user_count: number;
}

export interface LabsSimilarArtistItem {
  artist_mbid: string;
  name: string;
  score: number;
  reference_mbid?: string;
}

export interface LabsSimilarRecordingItem {
  recording_mbid: string;
  recording_name: string;
  artist_credit_name: string;
  artist_mbids?: string[];
  release_mbid?: string;
  release_name?: string;
  score: number;
}
