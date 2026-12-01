import { db } from '@db/db';
import { albumsArtists, albums, albumsSongs } from '@db/schema';
import { and, asc, desc, eq, EmptyFilter, sql } from 'drizzle-orm';

export const isAlbumWithIdAvailable = async (albumId: number, trx: DB | DBTransaction = db) => {
  const data = await trx.select({}).from(albums).where(eq(albums.id, albumId));

  return data.length > 0;
};

export const isAlbumWithTitleAvailable = async (title: string, trx: DB | DBTransaction = db) => {
  const data = await trx.select({}).from(albums).where(eq(albums.title, title));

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

export const getAlbumById = async (albumId: number, trx: DB | DBTransaction = db) => {
  const data = await trx.query.albums.findFirst({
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

  return data;
};

export const getAlbumWithTitle = async (title: string, trx: DB | DBTransaction = db) => {
  const data = await trx.query.albums.findFirst({
    where: { titleCI: title } // citext column for case-insensitive match
  });

  return data;
};

export const linkSongToAlbum = async (
  albumId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  return trx.insert(albumsSongs).values({ albumId, songId });
};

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
  return trx
    .delete(albumsSongs)
    .where(and(eq(albumsSongs.albumId, albumId), eq(albumsSongs.songId, songId)));
};

export const linkArtistToAlbum = async (
  albumId: number,
  artistId: number,
  trx: DB | DBTransaction = db
) => {
  return trx.insert(albumsArtists).values({ albumId, artistId });
};

export const createAlbum = async (
  album: typeof albums.$inferInsert,
  trx: DB | DBTransaction = db
) => {
  const data = await trx.insert(albums).values(album).returning();

  return data[0];
};

export const updateAlbumMbid = async (
  albumId: number,
  mbid: string,
  trx: DB | DBTransaction = db
) => {
  return trx.update(albums).set({ mbid }).where(eq(albums.id, albumId));
};

export const getLinkedAlbumSong = async (
  albumId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  const data = await trx
    .select()
    .from(albumsSongs)
    .where(and(eq(albumsSongs.albumId, albumId), eq(albumsSongs.songId, songId)))
    .limit(1);

  return data.at(0);
};

export const getAlbumSongIds = async (albumId: number, trx: DB | DBTransaction = db) => {
  const data = await trx
    .select({ songId: albumsSongs.songId })
    .from(albumsSongs)
    .where(eq(albumsSongs.albumId, albumId));

  return data.map((row) => row.songId);
};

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
  return trx.delete(albums).where(eq(albums.id, albumId));
};
