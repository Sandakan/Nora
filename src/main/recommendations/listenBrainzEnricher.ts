import { db } from '@main/db/db';
import {
  albumsListenBrainzTags,
  artistsListenBrainzTags,
  artistSimilarities,
  listenBrainzTags,
  songAudioFeatures,
  songs,
  songsListenBrainzTags,
  songSimilarities
} from '@main/db/schema';
import logger from '@main/logger';
import { checkIfConnectedToInternet } from '@main/main';
import { getListenBrainzAuthData } from '@main/other/listenBrainz/auth';
import { listenBrainzFetch } from '@main/other/listenBrainz/client';
import { resolveSongMbids } from '@main/other/listenBrainz/mbidLookup';
import { eq, isNull } from 'drizzle-orm';

import type {
  PopularityRecordingItem,
  RecordingMetadataResponse
} from '../../types/listenbrainz_api';
import { build14DVector } from './featureIndexer';

export async function upsertListenBrainzTag(
  tagName: string,
  trx: DB | DBTransaction = db
): Promise<number | null> {
  const cleanName = tagName.trim();
  if (!cleanName) return null;

  try {
    const existing = await trx.query.listenBrainzTags.findFirst({
      where: { nameCI: cleanName }
    });
    if (existing) return existing.id;

    const inserted = await trx
      .insert(listenBrainzTags)
      .values({ name: cleanName })
      .onConflictDoNothing()
      .returning();

    if (inserted.length > 0) return inserted[0].id;

    const fallback = await trx.query.listenBrainzTags.findFirst({
      where: { nameCI: cleanName }
    });
    return fallback?.id ?? null;
  } catch (error) {
    logger.debug('Failed to upsert ListenBrainz tag', { tagName, error });
    return null;
  }
}

export async function saveSongListenBrainzTags(
  songId: number,
  tags: Array<{ name: string; count?: number }>,
  trx: DB | DBTransaction = db
): Promise<void> {
  for (const tag of tags) {
    const tagId = await upsertListenBrainzTag(tag.name, trx);
    if (!tagId) continue;

    const weight = Math.max(1, tag.count ?? 1);
    await trx
      .insert(songsListenBrainzTags)
      .values({ songId, tagId, weight })
      .onConflictDoUpdate({
        target: [songsListenBrainzTags.songId, songsListenBrainzTags.tagId],
        set: { weight, updatedAt: new Date() }
      })
      .catch(() => {});
  }
}

export async function saveArtistListenBrainzTags(
  artistId: number,
  tags: Array<{ name: string; count?: number }>,
  trx: DB | DBTransaction = db
): Promise<void> {
  for (const tag of tags) {
    const tagId = await upsertListenBrainzTag(tag.name, trx);
    if (!tagId) continue;

    const weight = Math.max(1, tag.count ?? 1);
    await trx
      .insert(artistsListenBrainzTags)
      .values({ artistId, tagId, weight })
      .onConflictDoUpdate({
        target: [artistsListenBrainzTags.artistId, artistsListenBrainzTags.tagId],
        set: { weight, updatedAt: new Date() }
      })
      .catch(() => {});
  }
}

export async function saveAlbumListenBrainzTags(
  albumId: number,
  tags: Array<{ name: string; count?: number }>,
  trx: DB | DBTransaction = db
): Promise<void> {
  for (const tag of tags) {
    const tagId = await upsertListenBrainzTag(tag.name, trx);
    if (!tagId) continue;

    const weight = Math.max(1, tag.count ?? 1);
    await trx
      .insert(albumsListenBrainzTags)
      .values({ albumId, tagId, weight })
      .onConflictDoUpdate({
        target: [albumsListenBrainzTags.albumId, albumsListenBrainzTags.tagId],
        set: { weight, updatedAt: new Date() }
      })
      .catch(() => {});
  }
}

export async function saveSongSimilarities(
  songId: number,
  similarities: Array<{ similarSongId: number; matchScore: number }>,
  trx: DB | DBTransaction = db
): Promise<void> {
  for (const sim of similarities) {
    if (sim.similarSongId === songId) continue;
    await trx
      .insert(songSimilarities)
      .values({
        songId,
        similarSongId: sim.similarSongId,
        matchScore: sim.matchScore
      })
      .onConflictDoUpdate({
        target: [songSimilarities.songId, songSimilarities.similarSongId],
        set: { matchScore: sim.matchScore, updatedAt: new Date() }
      })
      .catch(() => {});
  }
}

export async function saveArtistSimilarities(
  artistId: number,
  similarities: Array<{ similarArtistId: number; matchScore: number }>,
  trx: DB | DBTransaction = db
): Promise<void> {
  for (const sim of similarities) {
    if (sim.similarArtistId === artistId) continue;
    await trx
      .insert(artistSimilarities)
      .values({
        artistId,
        similarArtistId: sim.similarArtistId,
        matchScore: sim.matchScore
      })
      .onConflictDoUpdate({
        target: [artistSimilarities.artistId, artistSimilarities.similarArtistId],
        set: { matchScore: sim.matchScore, updatedAt: new Date() }
      })
      .catch(() => {});
  }
}

let isEnriching = false;

/**
 * Background enrichment worker: resolves missing MBIDs for unsynced indexed songs, fetches global
 * popularity + recording tags from official ListenBrainz, and updates the 14D acoustic vector.
 */
export async function enrichSongsWithListenBrainz(batchSize = 20): Promise<number> {
  if (isEnriching || !checkIfConnectedToInternet()) return 0;

  const auth = await getListenBrainzAuthData();
  if (!auth || !auth.isOfficialServer) return 0;

  isEnriching = true;
  let enrichedCount = 0;

  try {
    const unsynced = await db
      .select({
        songId: songAudioFeatures.songId,
        rmsEnergy: songAudioFeatures.rmsEnergy,
        crestFactor: songAudioFeatures.crestFactor,
        zeroCrossingRate: songAudioFeatures.zeroCrossingRate,
        spectralCentroid: songAudioFeatures.spectralCentroid,
        lowEnergyRatio: songAudioFeatures.lowEnergyRatio,
        midEnergyRatio: songAudioFeatures.midEnergyRatio,
        highEnergyRatio: songAudioFeatures.highEnergyRatio,
        estimatedBpm: songAudioFeatures.estimatedBpm,
        pulseClarity: songAudioFeatures.pulseClarity,
        duration: songs.duration,
        bpm: songs.bpm,
        replayGainTrackGain: songs.replayGainTrackGain,
        year: songs.year,
        mbid: songs.mbid
      })
      .from(songAudioFeatures)
      .innerJoin(songs, eq(songAudioFeatures.songId, songs.id))
      .where(isNull(songAudioFeatures.listenBrainzSyncedAt))
      .limit(batchSize);

    if (unsynced.length === 0) return 0;

    // Resolve MBIDs for songs that don't have one yet
    const mbidBySongId = new Map<number, string>();
    for (const row of unsynced) {
      if (row.mbid) {
        mbidBySongId.set(row.songId, row.mbid);
      } else {
        const resolved = await resolveSongMbids(row.songId);
        if (resolved.recordingMbid) {
          mbidBySongId.set(row.songId, resolved.recordingMbid);
        }
      }
    }

    const uniqueMbids = [...new Set(mbidBySongId.values())];
    const popularityByMbid = new Map<string, PopularityRecordingItem>();
    let metadataByMbid: RecordingMetadataResponse = {};

    if (uniqueMbids.length > 0) {
      try {
        const popItems = await listenBrainzFetch<PopularityRecordingItem[]>(
          '/1/popularity/recording',
          {
            baseUrl: auth.serverUrl,
            token: auth.token,
            method: 'POST',
            body: { recording_mbids: uniqueMbids }
          }
        );
        if (Array.isArray(popItems)) {
          for (const item of popItems) {
            popularityByMbid.set(item.recording_mbid, item);
          }
        }
      } catch (error) {
        logger.debug('Failed batch popularity fetch from ListenBrainz', { error });
      }

      try {
        metadataByMbid = await listenBrainzFetch<RecordingMetadataResponse>(
          '/1/metadata/recording/',
          {
            baseUrl: auth.serverUrl,
            token: auth.token,
            method: 'POST',
            body: { recording_mbids: uniqueMbids, inc: 'tag' }
          }
        );
      } catch (error) {
        logger.debug('Failed batch recording metadata fetch from ListenBrainz', { error });
      }
    }

    const now = new Date();
    for (const row of unsynced) {
      const mbid = mbidBySongId.get(row.songId);
      const pop = mbid ? popularityByMbid.get(mbid) : undefined;
      const meta = mbid ? metadataByMbid[mbid] : undefined;

      const globalListeners = pop?.total_user_count ?? null;
      const globalPlaycount = pop?.total_listen_count ?? null;

      const updatedVector =
        row.rmsEnergy !== null &&
        row.crestFactor !== null &&
        row.zeroCrossingRate !== null &&
        row.spectralCentroid !== null &&
        row.lowEnergyRatio !== null &&
        row.midEnergyRatio !== null &&
        row.highEnergyRatio !== null &&
        row.estimatedBpm !== null &&
        row.pulseClarity !== null
          ? build14DVector(
              {
                rmsEnergy: row.rmsEnergy,
                crestFactor: row.crestFactor,
                zeroCrossingRate: row.zeroCrossingRate,
                spectralCentroid: row.spectralCentroid,
                lowEnergyRatio: row.lowEnergyRatio,
                midEnergyRatio: row.midEnergyRatio,
                highEnergyRatio: row.highEnergyRatio,
                estimatedBpm: row.estimatedBpm,
                pulseClarity: row.pulseClarity
              },
              {
                bpm: row.bpm,
                replayGainTrackGain: row.replayGainTrackGain,
                durationSecs: row.duration,
                year: row.year,
                globalListeners
              }
            )
          : undefined;

      await db
        .update(songAudioFeatures)
        .set({
          globalListeners,
          globalPlaycount,
          listenBrainzSyncedAt: now,
          ...(updatedVector ? { featureVector: updatedVector } : {}),
          updatedAt: now
        })
        .where(eq(songAudioFeatures.songId, row.songId));

      const rawTags = [
        ...(meta?.tag?.recording ?? []),
        ...(meta?.tag?.artist ?? []),
        ...(meta?.tag?.release_group ?? [])
      ];
      if (rawTags.length > 0) {
        const deduped = new Map<string, number>();
        for (const t of rawTags) {
          const key = t.tag.trim().toLowerCase();
          if (!key) continue;
          deduped.set(key, Math.max(deduped.get(key) ?? 0, t.count ?? 1));
        }
        await saveSongListenBrainzTags(
          row.songId,
          [...deduped.entries()].slice(0, 15).map(([name, count]) => ({ name, count }))
        );
      }

      enrichedCount += 1;
    }

    return enrichedCount;
  } catch (error) {
    logger.warn('ListenBrainz background enrichment failed', { error });
    return enrichedCount;
  } finally {
    isEnriching = false;
  }
}
