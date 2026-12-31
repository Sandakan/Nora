import path from 'path';

import { normalizeGenres } from '@main/core/normalizeGenres';
import { db } from '@main/db/db';
import {
  createAlbum,
  getAlbumWithTitle,
  linkSongToAlbum,
  updateAlbumMbid
} from '@main/db/queries/albums';
import {
  createArtist,
  getArtistWithName,
  linkSongToArtist,
  updateArtistMbid
} from '@main/db/queries/artists';
import {
  getArtworksByPaths,
  linkArtworksToAlbum,
  linkArtworksToArtist,
  linkArtworksToGenre,
  linkArtworksToSong
} from '@main/db/queries/artworks';
import { createGenre, getGenreWithTitle, linkSongToGenre } from '@main/db/queries/genres';
import { saveSong } from '@main/db/queries/songs';
import type { albums, artists, artworks, genres, songs } from '@main/db/schema';

import { DEFAULT_FILE_URL } from '../filesystem';
import logger from '../logger';
import {
  cleanupPreparedArtworks,
  getDefaultArtworkPaths,
  persistPreparedArtworks,
  releaseArtworkPaths,
  retainArtworkPaths,
  type PreparedArtworkFiles
} from '../other/artworks';
import { savePalette } from '../other/generatePalette';
import type { ParsedSongBatchItem, WorkerArtworkResult } from '../workers/parseWorkerTypes';
import manageAlbumArtistOfParsedSong from './manageAlbumArtistOfParsedSong';

export interface BatchImportCache {
  artworksByKey: Map<string, (typeof artworks.$inferSelect)[]>;
  albumsByTitle: Map<string, typeof albums.$inferSelect>;
  artistsByName: Map<string, typeof artists.$inferSelect>;
  genresByName: Map<string, typeof genres.$inferSelect>;
  palettedArtworkIds: Set<number>;
}

export const createBatchImportCache = (): BatchImportCache => ({
  artworksByKey: new Map(),
  albumsByTitle: new Map(),
  artistsByName: new Map(),
  genresByName: new Map(),
  palettedArtworkIds: new Set()
});

interface StagedCacheDelta {
  artworksByKey: Map<string, (typeof artworks.$inferSelect)[]>;
  albumsByTitle: Map<string, typeof albums.$inferSelect>;
  artistsByName: Map<string, typeof artists.$inferSelect>;
  genresByName: Map<string, typeof genres.$inferSelect>;
  palettedArtworkIds: Set<number>;
}

const createStagedDelta = (): StagedCacheDelta => ({
  artworksByKey: new Map(),
  albumsByTitle: new Map(),
  artistsByName: new Map(),
  genresByName: new Map(),
  palettedArtworkIds: new Set()
});

const mergeDeltaIntoCache = (cache: BatchImportCache, delta: StagedCacheDelta): void => {
  for (const [k, v] of delta.artworksByKey) cache.artworksByKey.set(k, v);
  for (const [k, v] of delta.albumsByTitle) cache.albumsByTitle.set(k, v);
  for (const [k, v] of delta.artistsByName) cache.artistsByName.set(k, v);
  for (const [k, v] of delta.genresByName) cache.genresByName.set(k, v);
  for (const id of delta.palettedArtworkIds) cache.palettedArtworkIds.add(id);
};

export interface BatchCommitResult {
  committedCount: number;
  songIds: number[];
  newArtistIds: number[];
  artistIds: number[];
  newAlbumIds: number[];
  albumIds: number[];
  newGenreIds: number[];
  genreIds: number[];
  songsMissingPalette: number;
  failedItems: { item: ParsedSongBatchItem; error: unknown }[];
}

export const toPreparedArtworkFiles = (artwork: WorkerArtworkResult): PreparedArtworkFiles => {
  if (artwork.kind === 'default') {
    return getDefaultArtworkPaths('songs');
  }
  return {
    isDefaultArtwork: false,
    wasNewlyWritten: artwork.wasNewlyWritten,
    newlyWrittenPaths: artwork.newlyWrittenPaths,
    hash: artwork.hash,
    artworkPath: path.join(DEFAULT_FILE_URL, artwork.realArtworkPath),
    optimizedArtworkPath: path.join(DEFAULT_FILE_URL, artwork.realOptimizedArtworkPath),
    realArtworkPath: artwork.realArtworkPath,
    realOptimizedArtworkPath: artwork.realOptimizedArtworkPath
  };
};

export const toSongInsertRow = (item: ParsedSongBatchItem): typeof songs.$inferInsert => {
  const { fileCreatedAtMs, fileModifiedAtMs, ...rest } = item.payload.songInfo;
  return {
    ...rest,
    fileCreatedAt: new Date(fileCreatedAtMs),
    fileModifiedAt: new Date(fileModifiedAtMs),
    folderId: item.folderId
  };
};

const normalizeKey = (value: string): string => value.trim().toLowerCase();

const commitItemsInTransaction = async (
  items: ParsedSongBatchItem[],
  cache: BatchImportCache
): Promise<Omit<BatchCommitResult, 'failedItems'>> => {
  const delta = createStagedDelta();
  const songIds: number[] = [];
  const newArtistIds = new Set<number>();
  const artistIds = new Set<number>();
  const newAlbumIds = new Set<number>();
  const albumIds = new Set<number>();
  const newGenreIds = new Set<number>();
  const genreIds = new Set<number>();
  let songsMissingPalette = 0;

  await db.transaction(async (trx) => {
    for (const item of items) {
      const songData = await saveSong(toSongInsertRow(item), trx);
      songIds.push(songData.id);

      const prepared = toPreparedArtworkFiles(item.payload.artwork);
      const artworkCacheKey = `${prepared.realArtworkPath}|${prepared.realOptimizedArtworkPath}`;

      let artworkData = delta.artworksByKey.get(artworkCacheKey);
      if (!artworkData) {
        const cachedArtworks = cache.artworksByKey.get(artworkCacheKey);
        if (cachedArtworks && cachedArtworks.length > 0) {
          // Revalidate session-cached rows inside this transaction in case a concurrent song
          // deletion removed the artwork rows between batches.
          const currentRows = await getArtworksByPaths(
            Array.from(new Set(cachedArtworks.map((row) => row.path))),
            trx
          );
          const currentIds = new Set(currentRows.map((row) => row.id));
          if (cachedArtworks.every((row) => currentIds.has(row.id))) {
            artworkData = cachedArtworks;
            delta.artworksByKey.set(artworkCacheKey, artworkData);
          }
        }
      }
      if (!artworkData) {
        artworkData = await persistPreparedArtworks(prepared, trx);
        delta.artworksByKey.set(artworkCacheKey, artworkData);
      }

      await linkArtworksToSong(
        artworkData.map((artwork) => ({ songId: songData.id, artworkId: artwork.id })),
        trx
      );

      const optimizedArtwork = artworkData[1] ?? artworkData[0];
      if (optimizedArtwork) {
        const hasPalette =
          delta.palettedArtworkIds.has(optimizedArtwork.id) ||
          cache.palettedArtworkIds.has(optimizedArtwork.id);
        if (!hasPalette) {
          if (item.payload.palette) {
            await savePalette(optimizedArtwork.id, item.payload.palette, trx);
            delta.palettedArtworkIds.add(optimizedArtwork.id);
          } else {
            songsMissingPalette += 1;
          }
        }
      }

      const fullArtworkId = artworkData[0].id;

      // Album management with staged + session cache
      const albumName = item.payload.album?.trim();
      let relevantAlbum: typeof albums.$inferSelect | undefined;
      if (albumName) {
        const albumKey = normalizeKey(albumName);
        let existingAlbum = delta.albumsByTitle.get(albumKey) ?? cache.albumsByTitle.get(albumKey);
        if (!existingAlbum) {
          existingAlbum = await getAlbumWithTitle(albumName, trx);
          if (existingAlbum) {
            delta.albumsByTitle.set(albumKey, existingAlbum);
          }
        }

        if (existingAlbum) {
          if (!existingAlbum.mbid && item.payload.albumMbid) {
            existingAlbum = { ...existingAlbum, mbid: item.payload.albumMbid };
            await updateAlbumMbid(existingAlbum.id, item.payload.albumMbid, trx);
            delta.albumsByTitle.set(albumKey, existingAlbum);
          }
          await linkSongToAlbum(existingAlbum.id, songData.id, trx);
          relevantAlbum = existingAlbum;
        } else {
          const created = await createAlbum(
            { title: albumName, year: songData.year, mbid: item.payload.albumMbid },
            trx
          );
          await linkArtworksToAlbum([{ albumId: created.id, artworkId: fullArtworkId }], trx);
          await linkSongToAlbum(created.id, songData.id, trx);
          delta.albumsByTitle.set(albumKey, created);
          relevantAlbum = created;
          newAlbumIds.add(created.id);
        }
        albumIds.add(relevantAlbum.id);
      }

      // Artist management with staged + session cache
      const songArtists = item.payload.artists;
      if (songArtists.length > 0) {
        const isSingleArtist = songArtists.length === 1;
        const linkedArtistIds = new Set<number>();

        for (const rawArtistName of songArtists) {
          const artistName = rawArtistName.trim();
          if (!artistName) continue;
          const artistKey = normalizeKey(artistName);

          let existingArtist =
            delta.artistsByName.get(artistKey) ?? cache.artistsByName.get(artistKey);
          if (!existingArtist) {
            existingArtist = await getArtistWithName(artistName, trx);
            if (existingArtist) {
              delta.artistsByName.set(artistKey, existingArtist);
            }
          }

          if (existingArtist) {
            if (isSingleArtist && !existingArtist.mbid && item.payload.artistMbid) {
              existingArtist = { ...existingArtist, mbid: item.payload.artistMbid };
              await updateArtistMbid(existingArtist.id, item.payload.artistMbid, trx);
              delta.artistsByName.set(artistKey, existingArtist);
            }
            if (!linkedArtistIds.has(existingArtist.id)) {
              linkedArtistIds.add(existingArtist.id);
              await linkSongToArtist(existingArtist.id, songData.id, trx);
              artistIds.add(existingArtist.id);
            }
          } else {
            const created = await createArtist(
              { name: artistName, mbid: isSingleArtist ? item.payload.artistMbid : undefined },
              trx
            );
            await linkArtworksToArtist([{ artistId: created.id, artworkId: fullArtworkId }], trx);
            await linkSongToArtist(created.id, songData.id, trx);
            delta.artistsByName.set(artistKey, created);
            linkedArtistIds.add(created.id);
            artistIds.add(created.id);
            newArtistIds.add(created.id);
          }
        }
      }

      // Album artist management
      if (item.payload.albumArtists.length > 0 && relevantAlbum) {
        await manageAlbumArtistOfParsedSong(
          { albumArtists: item.payload.albumArtists, albumId: relevantAlbum.id },
          trx
        );
      }

      // Genre management with staged + session cache
      const songGenres = normalizeGenres(item.payload.genres);
      if (songGenres.length > 0) {
        const linkedGenreIds = new Set<number>();

        for (const genreName of songGenres) {
          const genreKey = normalizeKey(genreName);

          let existingGenre = delta.genresByName.get(genreKey) ?? cache.genresByName.get(genreKey);
          if (!existingGenre) {
            existingGenre = await getGenreWithTitle(genreName, trx);
            if (existingGenre) {
              delta.genresByName.set(genreKey, existingGenre);
            }
          }

          if (existingGenre) {
            if (!linkedGenreIds.has(existingGenre.id)) {
              linkedGenreIds.add(existingGenre.id);
              await linkSongToGenre(existingGenre.id, songData.id, trx);
              genreIds.add(existingGenre.id);
            }
          } else {
            const created = await createGenre({ name: genreName }, trx);
            await linkArtworksToGenre([{ genreId: created.id, artworkId: fullArtworkId }], trx);
            await linkSongToGenre(created.id, songData.id, trx);
            delta.genresByName.set(genreKey, created);
            linkedGenreIds.add(created.id);
            genreIds.add(created.id);
            newGenreIds.add(created.id);
          }
        }
      }
    }
  });

  // Merge staged cache ONLY after the transaction commits successfully.
  mergeDeltaIntoCache(cache, delta);

  return {
    committedCount: songIds.length,
    songIds,
    newArtistIds: Array.from(newArtistIds),
    artistIds: Array.from(artistIds),
    newAlbumIds: Array.from(newAlbumIds),
    albumIds: Array.from(albumIds),
    newGenreIds: Array.from(newGenreIds),
    genreIds: Array.from(genreIds),
    songsMissingPalette
  };
};

/**
 * Commits a micro-batch of worker-parsed songs in a single PGlite transaction with a staged
 * transactional cache. If the batch fails, falls back to committing items individually so one bad
 * record never discards valid sibling songs.
 */
export const commitParsedSongsBatch = async (
  items: ParsedSongBatchItem[],
  cache: BatchImportCache
): Promise<BatchCommitResult> => {
  if (items.length === 0) {
    return {
      committedCount: 0,
      songIds: [],
      newArtistIds: [],
      artistIds: [],
      newAlbumIds: [],
      albumIds: [],
      newGenreIds: [],
      genreIds: [],
      songsMissingPalette: 0,
      failedItems: []
    };
  }

  const batchArtworkPaths = items.flatMap((item) =>
    item.payload.artwork.kind === 'hashed'
      ? [item.payload.artwork.realArtworkPath, item.payload.artwork.realOptimizedArtworkPath]
      : []
  );
  retainArtworkPaths(batchArtworkPaths);

  try {
    const res = await commitItemsInTransaction(items, cache);
    releaseArtworkPaths(batchArtworkPaths);
    return { ...res, failedItems: [] };
  } catch (batchError) {
    if (items.length === 1) {
      releaseArtworkPaths(batchArtworkPaths);
      const onlyItem = items[0];
      const prepared = toPreparedArtworkFiles(onlyItem.payload.artwork);
      await cleanupPreparedArtworks(prepared);
      return {
        committedCount: 0,
        songIds: [],
        newArtistIds: [],
        artistIds: [],
        newAlbumIds: [],
        albumIds: [],
        newGenreIds: [],
        genreIds: [],
        songsMissingPalette: 0,
        failedItems: [{ item: onlyItem, error: batchError }]
      };
    }

    logger.warn(
      `Micro-batch transaction failed for ${items.length} songs; falling back to per-song commits.`,
      { error: batchError }
    );

    const aggregated: BatchCommitResult = {
      committedCount: 0,
      songIds: [],
      newArtistIds: [],
      artistIds: [],
      newAlbumIds: [],
      albumIds: [],
      newGenreIds: [],
      genreIds: [],
      songsMissingPalette: 0,
      failedItems: []
    };
    const committedHashes = new Set<string>();
    const failedItems: { item: ParsedSongBatchItem; error: unknown }[] = [];

    try {
      for (const item of items) {
        try {
          const res = await commitItemsInTransaction([item], cache);
          aggregated.committedCount += res.committedCount;
          aggregated.songIds.push(...res.songIds);
          aggregated.newArtistIds.push(...res.newArtistIds);
          aggregated.artistIds.push(...res.artistIds);
          aggregated.newAlbumIds.push(...res.newAlbumIds);
          aggregated.albumIds.push(...res.albumIds);
          aggregated.newGenreIds.push(...res.newGenreIds);
          aggregated.genreIds.push(...res.genreIds);
          aggregated.songsMissingPalette += res.songsMissingPalette;
          if (item.payload.artwork.kind === 'hashed') {
            committedHashes.add(item.payload.artwork.hash);
          }
        } catch (itemError) {
          failedItems.push({ item, error: itemError });
        }
      }
    } finally {
      releaseArtworkPaths(batchArtworkPaths);
    }

    // Only clean up newly-written artwork files for failed items whose hash is NOT shared by any committed item.
    for (const failed of failedItems) {
      const art = failed.item.payload.artwork;
      if (art.kind === 'hashed' && !committedHashes.has(art.hash)) {
        await cleanupPreparedArtworks(toPreparedArtworkFiles(art));
      }
    }

    aggregated.failedItems = failedItems;
    return aggregated;
  }
};
