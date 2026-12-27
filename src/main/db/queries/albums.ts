import { db } from '@db/db';
import { createPreparedQuery } from '@db/prepared';
import { albumsArtists, albums, albumsSongs } from '@db/schema';
import { and, asc, desc, eq, EmptyFilter, sql, type Placeholder } from 'drizzle-orm';

const buildIsAlbumWithIdAvailable = (client: DB | DBTransaction, albumId: number | Placeholder) =>
  client.select({}).from(albums).where(eq(albums.id, albumId));

const isAlbumWithIdAvailablePrepared = createPreparedQuery((client) =>
  buildIsAlbumWithIdAvailable(client, sql.placeholder('albumId')).prepare(
    'albums_is_with_id_available'
  )
);

export const isAlbumWithIdAvailable = async (albumId: number, trx: DB | DBTransaction = db) => {
  const data =
    trx === db
      ? await isAlbumWithIdAvailablePrepared().execute({ albumId })
      : await buildIsAlbumWithIdAvailable(trx, albumId);

  return data.length > 0;
};

const buildIsAlbumWithTitleAvailable = (client: DB | DBTransaction, title: string | Placeholder) =>
  client.select({}).from(albums).where(eq(albums.title, title));

const isAlbumWithTitleAvailablePrepared = createPreparedQuery((client) =>
  buildIsAlbumWithTitleAvailable(client, sql.placeholder('title')).prepare(
    'albums_is_with_title_available'
  )
);

export const isAlbumWithTitleAvailable = async (title: string, trx: DB | DBTransaction = db) => {
  const data =
    trx === db
      ? await isAlbumWithTitleAvailablePrepared().execute({ title })
      : await buildIsAlbumWithTitleAvailable(trx, title);

  return data.length > 0;
};

export type GetAllAlbumsReturnType = Awaited<ReturnType<typeof getAllAlbums>>['data'];
const defaultGetAllAlbumsOptions = {
  albumIds: [] as number[],
  start: 0,
  end: 0,
  sortType: 'aToZ' as AlbumSortTypes
};
export type GetAllAlbumsOptions = Partial<typeof defaultGetAllAlbumsOptions>;
export const getAllAlbums = async (
  options: GetAllAlbumsOptions = defaultGetAllAlbumsOptions,
  trx: DB | DBTransaction = db
) => {
  const { albumIds = [], start = 0, end = 0, sortType = 'aToZ' } = options;

  const limit = end - start === 0 ? undefined : end - start;

  const data = await trx.query.albums.findMany({
    where: albumIds && albumIds.length > 0 ? { id: { in: albumIds } } : EmptyFilter,
    with: {
      artists: {
        with: {
          artist: {
            columns: {
              name: true,
              id: true
            }
          }
        }
      },
      songs: { with: { song: { columns: { id: true, title: true } } } },
      artworks: {
        with: {
          artwork: true
        }
      }
    },
    orderBy: (t) => {
      if (sortType === 'aToZ') return [asc(t.titleCI)];
      if (sortType === 'zToA') return [desc(t.titleCI)];
      if (sortType === 'noOfSongsDescending' || sortType === 'noOfSongsAscending') {
        const songCount = sql`(SELECT COUNT(*) FROM ${albumsSongs} WHERE ${albumsSongs.albumId} = ${t.id})`;
        const dir =
          sortType === 'noOfSongsDescending' ? sql`${songCount} DESC` : sql`${songCount} ASC`;
        return [dir, asc(t.titleCI)];
      }
      return [];
    },
    limit,
    offset: start
  });

  return {
    data,
    sortType,
    start,
    end
  };
};

const buildGetAlbumById = (client: DB | DBTransaction, albumId: number | Placeholder) =>
  client.query.albums.findFirst({
    where: { id: albumId },
    with: {
      artists: {
        with: {
          artist: {
            columns: {
              name: true,
              id: true
            }
          }
        }
      },
      songs: { with: { song: { columns: { id: true, title: true } } } },
      artworks: {
        with: {
          artwork: true
        }
      }
    }
  });

const getAlbumByIdPrepared = createPreparedQuery((client) =>
  buildGetAlbumById(client, sql.placeholder('albumId')).prepare('albums_get_by_id')
);

export const getAlbumById = async (albumId: number, trx: DB | DBTransaction = db) => {
  return trx === db ? getAlbumByIdPrepared().execute({ albumId }) : buildGetAlbumById(trx, albumId);
};

const buildGetAlbumWithTitle = (client: DB | DBTransaction, title: string | Placeholder) =>
  client.query.albums.findFirst({
    where: { titleCI: title } // citext column for case-insensitive match
  });

const getAlbumWithTitlePrepared = createPreparedQuery((client) =>
  buildGetAlbumWithTitle(client, sql.placeholder('title')).prepare('albums_get_with_title')
);

export const getAlbumWithTitle = async (title: string, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getAlbumWithTitlePrepared().execute({ title })
    : buildGetAlbumWithTitle(trx, title);
};

const buildLinkSongToAlbum = (
  client: DB | DBTransaction,
  albumId: number | Placeholder,
  songId: number | Placeholder
) => client.insert(albumsSongs).values({ albumId, songId });

const linkSongToAlbumPrepared = createPreparedQuery((client) =>
  buildLinkSongToAlbum(client, sql.placeholder('albumId'), sql.placeholder('songId')).prepare(
    'albums_link_song'
  )
);

export const linkSongToAlbum = async (
  albumId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? linkSongToAlbumPrepared().execute({ albumId, songId })
    : buildLinkSongToAlbum(trx, albumId, songId);
};

const buildUnlinkSongFromAlbum = (
  client: DB | DBTransaction,
  albumId: number | Placeholder,
  songId: number | Placeholder
) =>
  client
    .delete(albumsSongs)
    .where(and(eq(albumsSongs.albumId, albumId), eq(albumsSongs.songId, songId)));

const unlinkSongFromAlbumPrepared = createPreparedQuery((client) =>
  buildUnlinkSongFromAlbum(client, sql.placeholder('albumId'), sql.placeholder('songId')).prepare(
    'albums_unlink_song'
  )
);

/**
 * Unlinks a song from an album by deleting the relationship in the albumsSongs table. This does NOT
 * delete the album or song themselves - only the relationship between them.
 *
 * @param albumId - The ID of the album
 * @param songId - The ID of the song
 * @param trx - Database transaction instance (defaults to main db connection)
 * @returns Promise that resolves when the relationship is deleted
 */
export const unlinkSongFromAlbum = async (
  albumId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? unlinkSongFromAlbumPrepared().execute({ albumId, songId })
    : buildUnlinkSongFromAlbum(trx, albumId, songId);
};

const buildLinkArtistToAlbum = (
  client: DB | DBTransaction,
  albumId: number | Placeholder,
  artistId: number | Placeholder
) => client.insert(albumsArtists).values({ albumId, artistId });

const linkArtistToAlbumPrepared = createPreparedQuery((client) =>
  buildLinkArtistToAlbum(client, sql.placeholder('albumId'), sql.placeholder('artistId')).prepare(
    'albums_link_artist'
  )
);

export const linkArtistToAlbum = async (
  albumId: number,
  artistId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? linkArtistToAlbumPrepared().execute({ albumId, artistId })
    : buildLinkArtistToAlbum(trx, albumId, artistId);
};

export const createAlbum = async (
  album: typeof albums.$inferInsert,
  trx: DB | DBTransaction = db
) => {
  const data = await trx.insert(albums).values(album).returning();

  return data[0];
};

const buildUpdateAlbumMbid = (
  client: DB | DBTransaction,
  albumId: number | Placeholder,
  mbid: string | Placeholder,
  updatedAt: Date | Placeholder
) => client.update(albums).set({ mbid, updatedAt }).where(eq(albums.id, albumId));

const updateAlbumMbidPrepared = createPreparedQuery((client) =>
  buildUpdateAlbumMbid(
    client,
    sql.placeholder('albumId'),
    sql.placeholder('mbid'),
    sql.placeholder('updatedAt')
  ).prepare('albums_update_mbid')
);

export const updateAlbumMbid = async (
  albumId: number,
  mbid: string,
  trx: DB | DBTransaction = db
) => {
  const updatedAt = new Date();
  return trx === db
    ? updateAlbumMbidPrepared().execute({ albumId, mbid, updatedAt })
    : buildUpdateAlbumMbid(trx, albumId, mbid, updatedAt);
};

const buildGetLinkedAlbumSong = (
  client: DB | DBTransaction,
  albumId: number | Placeholder,
  songId: number | Placeholder
) =>
  client
    .select()
    .from(albumsSongs)
    .where(and(eq(albumsSongs.albumId, albumId), eq(albumsSongs.songId, songId)))
    .limit(1);

const getLinkedAlbumSongPrepared = createPreparedQuery((client) =>
  buildGetLinkedAlbumSong(client, sql.placeholder('albumId'), sql.placeholder('songId')).prepare(
    'albums_get_linked_song'
  )
);

export const getLinkedAlbumSong = async (
  albumId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  const data =
    trx === db
      ? await getLinkedAlbumSongPrepared().execute({ albumId, songId })
      : await buildGetLinkedAlbumSong(trx, albumId, songId);

  return data.at(0);
};

const buildGetAlbumSongIds = (client: DB | DBTransaction, albumId: number | Placeholder) =>
  client
    .select({ songId: albumsSongs.songId })
    .from(albumsSongs)
    .where(eq(albumsSongs.albumId, albumId));

const getAlbumSongIdsPrepared = createPreparedQuery((client) =>
  buildGetAlbumSongIds(client, sql.placeholder('albumId')).prepare('albums_get_song_ids')
);

export const getAlbumSongIds = async (albumId: number, trx: DB | DBTransaction = db) => {
  const data =
    trx === db
      ? await getAlbumSongIdsPrepared().execute({ albumId })
      : await buildGetAlbumSongIds(trx, albumId);

  return data.map((row) => row.songId);
};

const buildDeleteAlbum = (client: DB | DBTransaction, albumId: number | Placeholder) =>
  client.delete(albums).where(eq(albums.id, albumId));

const deleteAlbumPrepared = createPreparedQuery((client) =>
  buildDeleteAlbum(client, sql.placeholder('albumId')).prepare('albums_delete')
);

/**
 * Deletes an album from the database.
 *
 * **Cascade Behavior:**
 *
 * - All entries in `albumsSongs` linking this album to songs are automatically deleted (ON DELETE
 *   CASCADE)
 * - All entries in `albumsArtists` linking this album to artists are automatically deleted (ON DELETE
 *   CASCADE)
 * - All entries in `albumsArtworks` linking this album to artworks are automatically deleted (ON
 *   DELETE CASCADE)
 *
 * **Important:** This function should only be called after verifying the album has no remaining
 * songs. Use `getAlbumSongIds()` to check before deletion to prevent data inconsistency.
 *
 * @param albumId - The ID of the album to delete
 * @param trx - Database transaction instance (defaults to main db connection)
 * @returns Promise that resolves when the album is deleted
 */
export const deleteAlbum = async (albumId: number, trx: DB | DBTransaction = db) => {
  return trx === db ? deleteAlbumPrepared().execute({ albumId }) : buildDeleteAlbum(trx, albumId);
};
