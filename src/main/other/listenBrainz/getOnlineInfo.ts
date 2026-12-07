import { db } from '@main/db/db';
import { getAlbumById } from '@main/db/queries/albums';
import { getArtistById, updateArtistMbid } from '@main/db/queries/artists';
import { getSongById } from '@main/db/queries/songs';
import logger from '@main/logger';
import { checkIfConnectedToInternet } from '@main/main';
import {
  saveAlbumListenBrainzTags,
  saveArtistListenBrainzTags,
  saveArtistSimilarities,
  saveSongListenBrainzTags,
  saveSongSimilarities
} from '@main/recommendations/listenBrainzEnricher';
import { convertToArtist, convertToSongData } from '@main/utils/convert';

import type {
  ArtistMetadataResponse,
  LabsSimilarArtistItem,
  LabsSimilarRecordingItem,
  ListenBrainzTagItem,
  PopularityArtistItem,
  PopularityRecordingItem,
  PopularityReleaseGroupItem,
  RecordingMetadataResponse,
  ReleaseGroupMetadataResponse
} from '../../../types/listenbrainz_api';
import { getListenBrainzAuthData } from './auth';
import { listenBrainzFetch } from './client';
import {
  LISTENBRAINZ_LABS_BASE_URL,
  LISTENBRAINZ_WEB_BASE_URL,
  MUSICBRAINZ_WEB_BASE_URL
} from './constants';
import { resolveSongMbids } from './mbidLookup';

function mapTags(items?: ListenBrainzTagItem[]): Tag[] {
  if (!items || items.length === 0) return [];
  const seen = new Map<string, Tag>();
  for (const item of items) {
    const name = item.tag?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const existing = seen.get(key);
    if (!existing || (item.count ?? 0) > (existing.count ?? 0)) {
      seen.set(key, {
        name,
        count: item.count,
        url: `${LISTENBRAINZ_WEB_BASE_URL}/explore/tag/${encodeURIComponent(name)}`
      });
    }
  }
  return [...seen.values()].sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, 12);
}

async function resolveArtistMbid(
  artistId: number,
  existingMbid?: string | null
): Promise<string | undefined> {
  if (existingMbid) return existingMbid;

  const artistSongs = await db.query.artistsSongs.findMany({
    where: { artistId },
    columns: { songId: true },
    limit: 3
  });

  for (const link of artistSongs) {
    const resolved = await resolveSongMbids(link.songId);
    if (resolved.artistMbids && resolved.artistMbids.length === 1) {
      await updateArtistMbid(artistId, resolved.artistMbids[0]).catch(() => {});
      return resolved.artistMbids[0];
    }
  }
  return undefined;
}

const LABS_SIMILAR_ALGORITHM =
  'session_based_days_1800_session_300_contribution_3_threshold_10_limit_100_filter_True_skip_30';

const inFlightArtistOnlineInfo = new Map<
  number,
  Promise<
    | {
        similarArtists?: SimilarArtistInfo;
        tags?: Tag[];
        stats?: ListenBrainzStats;
        listenBrainzUrl?: string;
        musicBrainzUrl?: string;
      }
    | undefined
  >
>();
const inFlightAlbumOnlineInfo = new Map<number, Promise<OnlineAlbumInfo | undefined>>();
const inFlightSimilarTracks = new Map<number, Promise<SimilarTracksOutput | undefined>>();
const labsFailedMbids = new Set<string>();

export function getArtistOnlineInfoFromListenBrainz(artistId: number): Promise<
  | {
      similarArtists?: SimilarArtistInfo;
      tags?: Tag[];
      stats?: ListenBrainzStats;
      listenBrainzUrl?: string;
      musicBrainzUrl?: string;
    }
  | undefined
> {
  const existing = inFlightArtistOnlineInfo.get(artistId);
  if (existing) return existing;

  const promise = getArtistOnlineInfoFromListenBrainzInternal(artistId).finally(() => {
    inFlightArtistOnlineInfo.delete(artistId);
  });
  inFlightArtistOnlineInfo.set(artistId, promise);
  return promise;
}

async function getArtistOnlineInfoFromListenBrainzInternal(artistId: number): Promise<
  | {
      similarArtists?: SimilarArtistInfo;
      tags?: Tag[];
      stats?: ListenBrainzStats;
      listenBrainzUrl?: string;
      musicBrainzUrl?: string;
    }
  | undefined
> {
  if (!checkIfConnectedToInternet()) return undefined;

  const auth = await getListenBrainzAuthData();
  if (!auth || !auth.isOfficialServer) return undefined;

  const artistRow = await getArtistById(artistId);
  if (!artistRow) return undefined;

  const artistMbid = await resolveArtistMbid(artistId, artistRow.mbid);
  if (!artistMbid) return undefined;

  let tags: Tag[] = [];
  let stats: ListenBrainzStats | undefined;
  let similarArtists: SimilarArtistInfo | undefined;

  const [metaRes, popRes, labsRes] = await Promise.allSettled([
    listenBrainzFetch<ArtistMetadataResponse>('/1/metadata/artist/', {
      baseUrl: auth.serverUrl,
      token: auth.token,
      method: 'GET',
      query: { artist_mbids: artistMbid, inc: 'tag' }
    }),
    listenBrainzFetch<PopularityArtistItem[]>('/1/popularity/artist', {
      baseUrl: auth.serverUrl,
      token: auth.token,
      method: 'POST',
      body: { artist_mbids: [artistMbid] }
    }),
    labsFailedMbids.has(`artist:${artistMbid}`)
      ? Promise.resolve([] as LabsSimilarArtistItem[])
      : listenBrainzFetch<LabsSimilarArtistItem[]>('/similar-artists/json', {
          baseUrl: LISTENBRAINZ_LABS_BASE_URL,
          method: 'POST',
          body: [
            {
              artist_mbids: [artistMbid],
              algorithm: LABS_SIMILAR_ALGORITHM
            }
          ]
        }).catch((err) => {
          labsFailedMbids.add(`artist:${artistMbid}`);
          throw err;
        })
  ]);

  if (metaRes.status === 'fulfilled' && Array.isArray(metaRes.value) && metaRes.value[0]) {
    tags = mapTags(metaRes.value[0].tag?.artist);
    if (tags.length > 0) {
      void saveArtistListenBrainzTags(artistId, tags);
    }
  }

  if (popRes.status === 'fulfilled' && Array.isArray(popRes.value) && popRes.value[0]) {
    stats = {
      totalListenCount: popRes.value[0].total_listen_count,
      totalUserCount: popRes.value[0].total_user_count
    };
  }

  if (labsRes.status === 'fulfilled' && Array.isArray(labsRes.value) && labsRes.value.length > 0) {
    const allLocalArtists = await db.query.artists.findMany({
      with: { artworks: { with: { artwork: true } }, songs: true, albums: true }
    });
    const byMbid = new Map(
      allLocalArtists.filter((a) => a.mbid).map((a) => [a.mbid!.toLowerCase(), a])
    );
    const byName = new Map(allLocalArtists.map((a) => [a.name.trim().toLowerCase(), a]));

    const availableArtists: SimilarArtist[] = [];
    const unAvailableArtists: SimilarArtist[] = [];
    const similaritiesToSave: Array<{ similarArtistId: number; matchScore: number }> = [];

    for (const item of labsRes.value.slice(0, 15)) {
      if (!item.name || item.artist_mbid === artistMbid) continue;
      const localMatch =
        byMbid.get(item.artist_mbid.toLowerCase()) ?? byName.get(item.name.trim().toLowerCase());
      const url = `${LISTENBRAINZ_WEB_BASE_URL}/artist/${item.artist_mbid}/`;

      if (localMatch && localMatch.id !== artistId) {
        const converted = convertToArtist(localMatch as Parameters<typeof convertToArtist>[0]);
        availableArtists.push({
          name: converted.name,
          mbid: item.artist_mbid,
          url,
          score: item.score,
          artistData: converted
        });
        similaritiesToSave.push({
          similarArtistId: localMatch.id,
          matchScore: item.score
        });
      } else if (!localMatch) {
        unAvailableArtists.push({
          name: item.name,
          mbid: item.artist_mbid,
          url,
          score: item.score
        });
      }
    }

    if (similaritiesToSave.length > 0) {
      void saveArtistSimilarities(artistId, similaritiesToSave);
    }

    if (availableArtists.length > 0 || unAvailableArtists.length > 0) {
      similarArtists = { availableArtists, unAvailableArtists };
    }
  }

  return {
    similarArtists,
    tags: tags.length > 0 ? tags : undefined,
    stats,
    listenBrainzUrl: `${LISTENBRAINZ_WEB_BASE_URL}/artist/${artistMbid}/`,
    musicBrainzUrl: `${MUSICBRAINZ_WEB_BASE_URL}/artist/${artistMbid}`
  };
}

export function getAlbumOnlineInfoFromListenBrainz(
  albumId: number
): Promise<OnlineAlbumInfo | undefined> {
  const existing = inFlightAlbumOnlineInfo.get(albumId);
  if (existing) return existing;

  const promise = getAlbumOnlineInfoFromListenBrainzInternal(albumId).finally(() => {
    inFlightAlbumOnlineInfo.delete(albumId);
  });
  inFlightAlbumOnlineInfo.set(albumId, promise);
  return promise;
}

async function getAlbumOnlineInfoFromListenBrainzInternal(
  albumId: number
): Promise<OnlineAlbumInfo | undefined> {
  if (!checkIfConnectedToInternet()) return undefined;

  const auth = await getListenBrainzAuthData();
  if (!auth || !auth.isOfficialServer) return undefined;

  const albumRow = await getAlbumById(albumId);
  if (!albumRow) return undefined;

  let releaseGroupMbid: string | undefined;
  let releaseMbid = albumRow.mbid ?? undefined;

  // Resolve via first album song's recording metadata to get release_group_mbid
  const albumSongLinks = await db.query.albumsSongs.findMany({
    where: { albumId },
    columns: { songId: true },
    limit: 3
  });

  for (const link of albumSongLinks) {
    const resolved = await resolveSongMbids(link.songId);
    if (resolved.releaseMbid && !releaseMbid) {
      releaseMbid = resolved.releaseMbid;
    }
    if (resolved.recordingMbid) {
      try {
        const recMeta = await listenBrainzFetch<RecordingMetadataResponse>(
          '/1/metadata/recording/',
          {
            baseUrl: auth.serverUrl,
            token: auth.token,
            method: 'POST',
            body: { recording_mbids: [resolved.recordingMbid], inc: 'release' }
          }
        );
        const rgMbid = recMeta[resolved.recordingMbid]?.release?.release_group_mbid;
        if (rgMbid) {
          releaseGroupMbid = rgMbid;
          break;
        }
      } catch (error) {
        logger.debug('Failed to resolve release_group_mbid for album', { albumId, error });
      }
    }
  }

  if (!releaseGroupMbid && !releaseMbid) return undefined;

  let tags: Tag[] = [];
  let stats: ListenBrainzStats | undefined;

  if (releaseGroupMbid) {
    const [metaRes, popRes] = await Promise.allSettled([
      listenBrainzFetch<ReleaseGroupMetadataResponse>('/1/metadata/release_group/', {
        baseUrl: auth.serverUrl,
        token: auth.token,
        method: 'GET',
        query: { release_group_mbids: releaseGroupMbid, inc: 'tag' }
      }),
      listenBrainzFetch<PopularityReleaseGroupItem[]>('/1/popularity/release-group', {
        baseUrl: auth.serverUrl,
        token: auth.token,
        method: 'POST',
        body: { release_group_mbids: [releaseGroupMbid] }
      })
    ]);

    if (metaRes.status === 'fulfilled' && metaRes.value[releaseGroupMbid]) {
      const entry = metaRes.value[releaseGroupMbid];
      tags = mapTags([...(entry.tag?.release_group ?? []), ...(entry.tag?.artist ?? [])]);
      if (tags.length > 0) {
        void saveAlbumListenBrainzTags(albumId, tags);
      }
    }

    if (popRes.status === 'fulfilled' && Array.isArray(popRes.value) && popRes.value[0]) {
      stats = {
        totalListenCount: popRes.value[0].total_listen_count,
        totalUserCount: popRes.value[0].total_user_count
      };
    }
  }

  const targetMbid = releaseGroupMbid ?? releaseMbid;
  return {
    mbid: targetMbid,
    tags: tags.length > 0 ? tags : undefined,
    stats,
    listenBrainzUrl: releaseGroupMbid
      ? `${LISTENBRAINZ_WEB_BASE_URL}/release-group/${releaseGroupMbid}/`
      : releaseMbid
        ? `${LISTENBRAINZ_WEB_BASE_URL}/release/${releaseMbid}/`
        : undefined,
    musicBrainzUrl: releaseGroupMbid
      ? `${MUSICBRAINZ_WEB_BASE_URL}/release-group/${releaseGroupMbid}`
      : releaseMbid
        ? `${MUSICBRAINZ_WEB_BASE_URL}/release/${releaseMbid}`
        : undefined
  };
}

export function getSimilarTracksFromListenBrainz(
  songId: number
): Promise<SimilarTracksOutput | undefined> {
  const existing = inFlightSimilarTracks.get(songId);
  if (existing) return existing;

  const promise = getSimilarTracksFromListenBrainzInternal(songId).finally(() => {
    inFlightSimilarTracks.delete(songId);
  });
  inFlightSimilarTracks.set(songId, promise);
  return promise;
}

async function getSimilarTracksFromListenBrainzInternal(
  songId: number
): Promise<SimilarTracksOutput | undefined> {
  if (!checkIfConnectedToInternet()) return undefined;

  const auth = await getListenBrainzAuthData();
  if (!auth || !auth.isOfficialServer) return undefined;

  const songRow = await getSongById(songId);
  if (!songRow) return undefined;

  const resolved = await resolveSongMbids(songId);
  const recordingMbid = resolved.recordingMbid;
  if (!recordingMbid) return undefined;

  const [metaRes, popRes, labsRes] = await Promise.allSettled([
    listenBrainzFetch<RecordingMetadataResponse>('/1/metadata/recording/', {
      baseUrl: auth.serverUrl,
      token: auth.token,
      method: 'POST',
      body: { recording_mbids: [recordingMbid], inc: 'tag' }
    }),
    listenBrainzFetch<PopularityRecordingItem[]>('/1/popularity/recording', {
      baseUrl: auth.serverUrl,
      token: auth.token,
      method: 'POST',
      body: { recording_mbids: [recordingMbid] }
    }),
    labsFailedMbids.has(`recording:${recordingMbid}`)
      ? Promise.resolve([] as LabsSimilarRecordingItem[])
      : listenBrainzFetch<LabsSimilarRecordingItem[]>('/similar-recordings/json', {
          baseUrl: LISTENBRAINZ_LABS_BASE_URL,
          method: 'POST',
          body: [
            {
              recording_mbids: [recordingMbid],
              algorithm: LABS_SIMILAR_ALGORITHM
            }
          ]
        }).catch((err) => {
          labsFailedMbids.add(`recording:${recordingMbid}`);
          throw err;
        })
  ]);

  let tags: Tag[] = [];
  if (metaRes.status === 'fulfilled' && metaRes.value[recordingMbid]) {
    const entry = metaRes.value[recordingMbid];
    tags = mapTags([
      ...(entry.tag?.recording ?? []),
      ...(entry.tag?.artist ?? []),
      ...(entry.tag?.release_group ?? [])
    ]);
    if (tags.length > 0) {
      void saveSongListenBrainzTags(songId, tags);
    }
  }

  let stats: ListenBrainzStats | undefined;
  if (popRes.status === 'fulfilled' && Array.isArray(popRes.value) && popRes.value[0]) {
    stats = {
      totalListenCount: popRes.value[0].total_listen_count,
      totalUserCount: popRes.value[0].total_user_count
    };
  }

  const availableTracks: SimilarTrack[] = [];
  const unAvailableTracks: SimilarTrack[] = [];

  if (labsRes.status === 'fulfilled' && Array.isArray(labsRes.value) && labsRes.value.length > 0) {
    const allLocalSongs = await db.query.songs.findMany({
      with: {
        artists: { with: { artist: true } },
        albums: { with: { album: true } },
        artworks: { with: { artwork: true } },
        genres: { with: { genre: true } }
      }
    });

    const byMbid = new Map(
      allLocalSongs.filter((s) => s.mbid).map((s) => [s.mbid!.toLowerCase(), s])
    );
    const byTitleArtist = new Map(
      allLocalSongs.map((s) => [
        `${s.title.trim().toLowerCase()}::${s.artists[0]?.artist.name.trim().toLowerCase() ?? ''}`,
        s
      ])
    );

    const similaritiesToSave: Array<{ similarSongId: number; matchScore: number }> = [];

    for (const item of labsRes.value.slice(0, 15)) {
      if (!item.recording_name || item.recording_mbid === recordingMbid) continue;
      const primaryArtist = item.artist_credit_name?.split(',')[0]?.trim().toLowerCase() ?? '';
      const localMatch =
        byMbid.get(item.recording_mbid.toLowerCase()) ??
        byTitleArtist.get(`${item.recording_name.trim().toLowerCase()}::${primaryArtist}`);

      const url = `${LISTENBRAINZ_WEB_BASE_URL}/track/${item.recording_mbid}/`;
      const artists = item.artist_credit_name ? [item.artist_credit_name] : [];

      if (localMatch && localMatch.id !== songId) {
        const fullSong = await getSongById(localMatch.id);
        if (!fullSong) continue;
        const converted = convertToSongData(fullSong);
        availableTracks.push({
          title: converted.title,
          artists: converted.artists?.map((a) => a.name) ?? artists,
          mbid: item.recording_mbid,
          url,
          score: item.score,
          songData: converted
        });
        similaritiesToSave.push({
          similarSongId: localMatch.id,
          matchScore: item.score
        });
      } else if (!localMatch) {
        unAvailableTracks.push({
          title: item.recording_name,
          artists,
          mbid: item.recording_mbid,
          url,
          score: item.score
        });
      }
    }

    if (similaritiesToSave.length > 0) {
      void saveSongSimilarities(songId, similaritiesToSave);
    }
  }

  return {
    availableTracks,
    unAvailableTracks,
    tags: tags.length > 0 ? tags : undefined,
    stats
  };
}
