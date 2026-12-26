import { and, eq, inArray, sql, type Placeholder } from 'drizzle-orm';

import { db } from '../db';
import { createPreparedQuery } from '../prepared';
import {
  albumsArtworks,
  artistsArtworks,
  artworks,
  artworksGenres,
  artworkSourceEnum,
  artworksPlaylists,
  artworksSongs
} from '../schema';

export const saveArtworks = async (
  data: {
    path: string;
    width: number;
    height: number;
    source: (typeof artworkSourceEnum.enumValues)[number];
  }[],
  trx: DB | DBTransaction = db
) => {
  const res = await trx.insert(artworks).values(data).returning();

  return res;
};

export const linkArtworksToSong = async (
  data: (typeof artworksSongs.$inferInsert)[],
  trx: DB | DBTransaction = db
) => {
  return trx.insert(artworksSongs).values(data).onConflictDoNothing().returning();
};

const buildGetArtworkIdsOfSong = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client
    .select({ artworkId: artworksSongs.artworkId })
    .from(artworksSongs)
    .where(eq(artworksSongs.songId, songId));

const getArtworkIdsOfSongPrepared = createPreparedQuery((client) =>
  buildGetArtworkIdsOfSong(client, sql.placeholder('songId')).prepare('artworks_get_ids_of_song')
);

export const syncSongArtworks = async (
  songId: number,
  artworksIds: number[],
  trx: DB | DBTransaction = db
) => {
  // Get current artwork ids for the song
  const current = await getArtworkIdsOfSong(songId, trx);

  const currentIds = current.map((row) => row.artworkId);

  // Determine which to add and which to remove
  const toAdd = artworksIds.filter((id) => !currentIds.includes(id));
  const toRemove = currentIds.filter((id) => !artworksIds.includes(id));

  // Remove unlinked
  if (toRemove.length > 0) {
    await trx
      .delete(artworksSongs)
      .where(and(eq(artworksSongs.songId, songId), inArray(artworksSongs.artworkId, toRemove)));
  }

  // Add new links
  if (toAdd.length > 0) {
    await trx.insert(artworksSongs).values(toAdd.map((artworkId) => ({ songId, artworkId })));
  }

  // Return the final set
  return getArtworkIdsOfSong(songId, trx);
};

export const linkArtworksToAlbum = async (
  data: (typeof albumsArtworks.$inferInsert)[],
  trx: DB | DBTransaction = db
) => {
  return trx.insert(albumsArtworks).values(data).onConflictDoNothing().returning();
};

export const linkArtworksToGenre = async (
  data: (typeof artworksGenres.$inferInsert)[],
  trx: DB | DBTransaction = db
) => {
  return trx.insert(artworksGenres).values(data).onConflictDoNothing().returning();
};

export const linkArtworksToArtist = async (
  data: (typeof artistsArtworks.$inferInsert)[],
  trx: DB | DBTransaction = db
) => {
  return trx.insert(artistsArtworks).values(data).onConflictDoNothing().returning();
};

const buildLinkArtworkToPlaylist = (
  client: DB | DBTransaction,
  playlistId: number | Placeholder,
  artworkId: number | Placeholder
) => client.insert(artworksPlaylists).values({ playlistId, artworkId });

const linkArtworkToPlaylistPrepared = createPreparedQuery((client) =>
  buildLinkArtworkToPlaylist(
    client,
    sql.placeholder('playlistId'),
    sql.placeholder('artworkId')
  ).prepare('artworks_link_to_playlist')
);

export const linkArtworkToPlaylist = async (
  playlistId: number,
  artworkId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? linkArtworkToPlaylistPrepared().execute({ playlistId, artworkId })
    : buildLinkArtworkToPlaylist(trx, playlistId, artworkId);
};

const buildGetArtistOnlineArtworksCount = (
  client: DB | DBTransaction,
  artistId: number | Placeholder
) =>
  client
    .select({ count: sql`COUNT(*)` })
    .from(artworks)
    .innerJoin(artistsArtworks, eq(artistsArtworks.artworkId, artworks.id))
    .where(eq(artistsArtworks.artistId, artistId));

const getArtistOnlineArtworksCountPrepared = createPreparedQuery((client) =>
  buildGetArtistOnlineArtworksCount(client, sql.placeholder('artistId')).prepare(
    'artworks_get_artist_online_count'
  )
);

export const getArtistOnlineArtworksCount = async (
  artistId: number,
  trx: DB | DBTransaction = db
) => {
  const data =
    trx === db
      ? await getArtistOnlineArtworksCountPrepared().execute({ artistId })
      : await buildGetArtistOnlineArtworksCount(trx, artistId);

  return data.at(0)?.count ?? 0;
};

export const deleteArtworks = async (artworkIds: number[], trx: DB | DBTransaction = db) => {
  const data = await trx.delete(artworks).where(inArray(artworks.id, artworkIds)).returning();
  return data;
};

export const updateArtwork = async (
  artworkId: number,
  data: Partial<typeof artworks.$inferInsert>,
  trx: DB | DBTransaction = db
) => {
  const updated = await trx.update(artworks).set(data).where(eq(artworks.id, artworkId));

  return updated;
};

export const getArtworkIdsOfSong = async (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getArtworkIdsOfSongPrepared().execute({ songId })
    : buildGetArtworkIdsOfSong(trx, songId);
};

export const getArtworksByPaths = async (paths: string[], trx: DB | DBTransaction = db) => {
  if (paths.length === 0) return [];
  return trx.select().from(artworks).where(inArray(artworks.path, paths));
};

const buildUnlinkAllArtworksFromSong = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client.delete(artworksSongs).where(eq(artworksSongs.songId, songId));

const unlinkAllArtworksFromSongPrepared = createPreparedQuery((client) =>
  buildUnlinkAllArtworksFromSong(client, sql.placeholder('songId')).prepare(
    'artworks_unlink_all_from_song'
  )
);

export const unlinkAllArtworksFromSong = async (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? unlinkAllArtworksFromSongPrepared().execute({ songId })
    : buildUnlinkAllArtworksFromSong(trx, songId);
};

/**
 * Deletes only those candidate artworks that are no longer referenced by any song, album, artist,
 * genre, or playlist. Returns the deleted rows so callers can safely unlink their managed files on
 * disk after the transaction commits.
 */
export const deleteUnreferencedArtworks = async (
  candidateArtworkIds: number[],
  trx: DB | DBTransaction = db
) => {
  const uniqueIds = Array.from(new Set(candidateArtworkIds));
  if (uniqueIds.length === 0) return [];

  return trx
    .delete(artworks)
    .where(
      and(
        inArray(artworks.id, uniqueIds),
        sql`NOT EXISTS (SELECT 1 FROM ${artworksSongs} WHERE ${artworksSongs.artworkId} = ${artworks.id})`,
        sql`NOT EXISTS (SELECT 1 FROM ${albumsArtworks} WHERE ${albumsArtworks.artworkId} = ${artworks.id})`,
        sql`NOT EXISTS (SELECT 1 FROM ${artistsArtworks} WHERE ${artistsArtworks.artworkId} = ${artworks.id})`,
        sql`NOT EXISTS (SELECT 1 FROM ${artworksGenres} WHERE ${artworksGenres.artworkId} = ${artworks.id})`,
        sql`NOT EXISTS (SELECT 1 FROM ${artworksPlaylists} WHERE ${artworksPlaylists.artworkId} = ${artworks.id})`
      )
    )
    .returning();
};
