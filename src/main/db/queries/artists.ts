import { db } from '@db/db';
import { createPreparedQuery } from '@db/prepared';
import { albumsArtists, artists, artistsSongs } from '@db/schema';
import { and, asc, desc, eq, inArray, sql, type Placeholder } from 'drizzle-orm';

const buildIsArtistWithNameAvailable = (client: DB | DBTransaction, name: string | Placeholder) =>
  client.select({}).from(artists).where(eq(artists.name, name)).limit(1);

const isArtistWithNameAvailablePrepared = createPreparedQuery((client) =>
  buildIsArtistWithNameAvailable(client, sql.placeholder('name')).prepare(
    'artists_is_with_name_available'
  )
);

export const isArtistWithNameAvailable = async (name: string, trx: DB | DBTransaction = db) => {
  const data =
    trx === db
      ? await isArtistWithNameAvailablePrepared().execute({ name })
      : await buildIsArtistWithNameAvailable(trx, name);

  return data.length > 0;
};

const buildGetArtistWithName = (client: DB | DBTransaction, name: string | Placeholder) =>
  client.query.artists.findFirst({
    where: { nameCI: name } // citext column for case-insensitive match
  });

const getArtistWithNamePrepared = createPreparedQuery((client) =>
  buildGetArtistWithName(client, sql.placeholder('name')).prepare('artists_get_with_name')
);

export const getArtistWithName = async (name: string, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getArtistWithNamePrepared().execute({ name })
    : buildGetArtistWithName(trx, name);
};

const buildGetArtistById = (client: DB | DBTransaction, id: number | Placeholder) =>
  client.query.artists.findFirst({
    where: { id },
    with: {
      songs: { with: { song: { columns: { id: true, title: true } } } },
      artworks: {
        with: {
          artwork: {
            with: {
              palette: {
                columns: { id: true },
                with: {
                  swatches: true
                }
              }
            }
          }
        }
      },
      albums: {
        with: {
          album: {
            columns: {
              title: true,
              id: true
            }
          }
        }
      }
    }
  });

const getArtistByIdPrepared = createPreparedQuery((client) =>
  buildGetArtistById(client, sql.placeholder('id')).prepare('artists_get_by_id')
);

export const getArtistById = async (id: number, trx: DB | DBTransaction = db) => {
  return trx === db ? getArtistByIdPrepared().execute({ id }) : buildGetArtistById(trx, id);
};

const buildLinkSongToArtist = (
  client: DB | DBTransaction,
  artistId: number | Placeholder,
  songId: number | Placeholder
) => client.insert(artistsSongs).values({ artistId, songId }).onConflictDoNothing().returning();

const linkSongToArtistPrepared = createPreparedQuery((client) =>
  buildLinkSongToArtist(client, sql.placeholder('artistId'), sql.placeholder('songId')).prepare(
    'artists_link_song'
  )
);

export const linkSongToArtist = async (
  artistId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? linkSongToArtistPrepared().execute({ artistId, songId })
    : buildLinkSongToArtist(trx, artistId, songId);
};

const buildUnlinkSongFromArtist = (
  client: DB | DBTransaction,
  artistId: number | Placeholder,
  songId: number | Placeholder
) =>
  client
    .delete(artistsSongs)
    .where(and(eq(artistsSongs.artistId, artistId), eq(artistsSongs.songId, songId)));

const unlinkSongFromArtistPrepared = createPreparedQuery((client) =>
  buildUnlinkSongFromArtist(client, sql.placeholder('artistId'), sql.placeholder('songId')).prepare(
    'artists_unlink_song'
  )
);

/**
 * Unlinks a song from an artist by deleting the relationship in the artistsSongs table. This does
 * NOT delete the artist or song themselves - only the relationship between them.
 *
 * @param artistId - The ID of the artist
 * @param songId - The ID of the song
 * @param trx - Database transaction instance (defaults to main db connection)
 * @returns Promise that resolves when the relationship is deleted
 */
export const unlinkSongFromArtist = async (
  artistId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? unlinkSongFromArtistPrepared().execute({ artistId, songId })
    : buildUnlinkSongFromArtist(trx, artistId, songId);
};

export const createArtist = async (
  artist: typeof artists.$inferInsert,
  trx: DB | DBTransaction = db
) => {
  const data = await trx.insert(artists).values(artist).returning();

  return data[0];
};

const buildUpdateArtistMbid = (
  client: DB | DBTransaction,
  artistId: number | Placeholder,
  mbid: string | Placeholder,
  updatedAt: Date | Placeholder
) => client.update(artists).set({ mbid, updatedAt }).where(eq(artists.id, artistId));

const updateArtistMbidPrepared = createPreparedQuery((client) =>
  buildUpdateArtistMbid(
    client,
    sql.placeholder('artistId'),
    sql.placeholder('mbid'),
    sql.placeholder('updatedAt')
  ).prepare('artists_update_mbid')
);

export const updateArtistMbid = async (
  artistId: number,
  mbid: string,
  trx: DB | DBTransaction = db
) => {
  const updatedAt = new Date();
  return trx === db
    ? updateArtistMbidPrepared().execute({ artistId, mbid, updatedAt })
    : buildUpdateArtistMbid(trx, artistId, mbid, updatedAt);
};

const buildGetLinkedAlbumArtist = (
  client: DB | DBTransaction,
  albumId: number | Placeholder,
  artistId: number | Placeholder
) =>
  client
    .select()
    .from(albumsArtists)
    .where(and(eq(albumsArtists.albumId, albumId), eq(albumsArtists.artistId, artistId)))
    .limit(1);

const getLinkedAlbumArtistPrepared = createPreparedQuery((client) =>
  buildGetLinkedAlbumArtist(
    client,
    sql.placeholder('albumId'),
    sql.placeholder('artistId')
  ).prepare('artists_get_linked_album')
);

export const getLinkedAlbumArtist = async (
  albumId: number,
  artistId: number,
  trx: DB | DBTransaction = db
) => {
  const data =
    trx === db
      ? await getLinkedAlbumArtistPrepared().execute({ albumId, artistId })
      : await buildGetLinkedAlbumArtist(trx, albumId, artistId);

  return data.at(0);
};

const buildGetLinkedSongArtist = (
  client: DB | DBTransaction,
  songId: number | Placeholder,
  artistId: number | Placeholder
) =>
  client
    .select()
    .from(artistsSongs)
    .where(and(eq(artistsSongs.songId, songId), eq(artistsSongs.artistId, artistId)))
    .limit(1);

const getLinkedSongArtistPrepared = createPreparedQuery((client) =>
  buildGetLinkedSongArtist(client, sql.placeholder('songId'), sql.placeholder('artistId')).prepare(
    'artists_get_linked_song'
  )
);

export const getLinkedSongArtist = async (
  songId: number,
  artistId: number,
  trx: DB | DBTransaction = db
) => {
  const data =
    trx === db
      ? await getLinkedSongArtistPrepared().execute({ songId, artistId })
      : await buildGetLinkedSongArtist(trx, songId, artistId);

  return data.at(0);
};

export type GetAllArtistsReturnType = Awaited<ReturnType<typeof getAllArtists>>['data'];
const defaultGetAllArtistsOptions = {
  artistIds: [] as number[],
  start: 0,
  end: 0,
  filterType: 'notSelected' as ArtistFilterTypes,
  sortType: 'aToZ' as ArtistSortTypes
};
export type GetAllArtistsOptions = Partial<typeof defaultGetAllArtistsOptions>;

export const getAllArtists = async (
  options: GetAllArtistsOptions,
  trx: DB | DBTransaction = db
) => {
  const {
    artistIds = [],
    start = 0,
    end = 0,
    filterType = 'notSelected',
    sortType = 'aToZ'
  } = options;
  const limit = end - start === 0 ? undefined : end - start;

  const data = await trx.query.artists.findMany({
    where: {
      ...(artistIds && artistIds.length > 0 ? { id: { in: artistIds } } : {}),
      ...(filterType === 'favorites' ? { isFavorite: true } : {})
    },
    with: {
      songs: { with: { song: { columns: { id: true, title: true } } } },
      artworks: {
        with: {
          artwork: {
            with: {
              palette: {
                columns: { id: true },
                with: {
                  swatches: true
                }
              }
            }
          }
        }
      },
      albums: {
        with: {
          album: {
            columns: {
              title: true,
              id: true
            }
          }
        }
      }
    },
    limit,
    offset: start,
    orderBy: (t) => {
      if (sortType === 'aToZ') return [asc(t.nameCI)];
      if (sortType === 'zToA') return [desc(t.nameCI)];
      if (sortType === 'noOfSongsDescending' || sortType === 'noOfSongsAscending') {
        const songCount = sql`(SELECT COUNT(*) FROM ${artistsSongs} WHERE ${artistsSongs.artistId} = ${t.id})`;
        const dir =
          sortType === 'noOfSongsDescending' ? sql`${songCount} DESC` : sql`${songCount} ASC`;
        return [dir, asc(t.nameCI)];
      }
      if (sortType === 'mostLovedDescending') return [desc(t.isFavorite), asc(t.nameCI)];
      if (sortType === 'mostLovedAscending') return [asc(t.isFavorite), asc(t.nameCI)];
      return [];
    }
  });

  return {
    data,
    sortType,
    filterType,
    start,
    end
  };
};

export const getArtistFavoriteStatus = (artistIds: number[], trx: DB | DBTransaction = db) => {
  return trx
    .select({ id: artists.id, isFavorite: artists.isFavorite })
    .from(artists)
    .where(inArray(artists.id, artistIds));
};

export const updateArtistFavoriteStatus = async (
  artistIds: number[],
  isFavorite: boolean,
  trx: DB | DBTransaction = db
) => {
  return trx.update(artists).set({ isFavorite }).where(inArray(artists.id, artistIds));
};

const buildGetArtistsOfASong = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client
    .select()
    .from(artists)
    .where(
      inArray(artists.id, sql`(SELECT "artistId" FROM "artistsSongs" WHERE "songId" = ${songId})`)
    );

const getArtistsOfASongPrepared = createPreparedQuery((client) =>
  buildGetArtistsOfASong(client, sql.placeholder('songId')).prepare('artists_get_by_song_id')
);

export const getArtistsOfASong = async (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getArtistsOfASongPrepared().execute({ songId })
    : buildGetArtistsOfASong(trx, songId);
};

export const getArtistsByName = async (names: string[], trx: DB | DBTransaction = db) => {
  const data = await trx.query.artists.findMany({
    where: { name: { in: names } },
    with: {
      songs: { with: { song: { columns: { id: true, title: true } } } },
      artworks: {
        with: {
          artwork: {
            with: {
              palette: {
                columns: { id: true },
                with: {
                  swatches: true
                }
              }
            }
          }
        }
      },
      albums: {
        with: {
          album: {
            columns: {
              title: true,
              id: true
            }
          }
        }
      }
    }
  });

  return data;
};

const buildGetArtistSongIds = (client: DB | DBTransaction, artistId: number | Placeholder) =>
  client
    .select({ songId: artistsSongs.songId })
    .from(artistsSongs)
    .where(eq(artistsSongs.artistId, artistId));

const getArtistSongIdsPrepared = createPreparedQuery((client) =>
  buildGetArtistSongIds(client, sql.placeholder('artistId')).prepare('artists_get_song_ids')
);

export const getArtistSongIds = async (artistId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getArtistSongIdsPrepared().execute({ artistId })
    : buildGetArtistSongIds(trx, artistId);
};

const buildDeleteArtist = (client: DB | DBTransaction, artistId: number | Placeholder) =>
  client.delete(artists).where(eq(artists.id, artistId));

const deleteArtistPrepared = createPreparedQuery((client) =>
  buildDeleteArtist(client, sql.placeholder('artistId')).prepare('artists_delete')
);

/**
 * Deletes an artist from the database.
 *
 * **Cascade Behavior:**
 *
 * - All entries in `artistsSongs` linking this artist to songs are automatically deleted (ON DELETE
 *   CASCADE)
 * - All entries in `albumsArtists` linking this artist to albums are automatically deleted (ON
 *   DELETE CASCADE)
 * - All entries in `artistsArtworks` linking this artist to artworks are automatically deleted (ON
 *   DELETE CASCADE)
 *
 * **Important:** This function should only be called after verifying the artist has no remaining
 * songs. Use `getArtistSongIds()` to check before deletion to prevent data inconsistency.
 *
 * @param artistId - The ID of the artist to delete
 * @param trx - Database transaction instance (defaults to main db connection)
 * @returns Promise that resolves when the artist is deleted
 */
export const deleteArtist = async (artistId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? deleteArtistPrepared().execute({ artistId })
    : buildDeleteArtist(trx, artistId);
};
