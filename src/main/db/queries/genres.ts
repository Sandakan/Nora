import { db } from '@db/db';
import { createPreparedQuery } from '@db/prepared';
import { genres, genresSongs } from '@db/schema';
import { and, asc, desc, eq, EmptyFilter, sql, type Placeholder } from 'drizzle-orm';

const buildIsGenreWithIdAvailable = (client: DB | DBTransaction, genreId: number | Placeholder) =>
  client.select({}).from(genres).where(eq(genres.id, genreId));

const isGenreWithIdAvailablePrepared = createPreparedQuery((client) =>
  buildIsGenreWithIdAvailable(client, sql.placeholder('genreId')).prepare(
    'genres_is_with_id_available'
  )
);

export const isGenreWithIdAvailable = async (genreId: number, trx: DB | DBTransaction = db) => {
  const data =
    trx === db
      ? await isGenreWithIdAvailablePrepared().execute({ genreId })
      : await buildIsGenreWithIdAvailable(trx, genreId);

  return data.length > 0;
};

const buildIsGenreWithTitleAvailable = (client: DB | DBTransaction, name: string | Placeholder) =>
  client.select({}).from(genres).where(eq(genres.name, name));

const isGenreWithTitleAvailablePrepared = createPreparedQuery((client) =>
  buildIsGenreWithTitleAvailable(client, sql.placeholder('name')).prepare(
    'genres_is_with_title_available'
  )
);

export const isGenreWithTitleAvailable = async (name: string, trx: DB | DBTransaction = db) => {
  const data =
    trx === db
      ? await isGenreWithTitleAvailablePrepared().execute({ name })
      : await buildIsGenreWithTitleAvailable(trx, name);

  return data.length > 0;
};

export type GetAllGenresReturnType = Awaited<ReturnType<typeof getAllGenres>>;

const defaultGetAllGenresOptions = {
  genreIds: [] as number[],
  start: 0,
  end: 0,
  sortType: 'aToZ' as GenreSortTypes
};
export type GetAllGenresOptions = Partial<typeof defaultGetAllGenresOptions>;
export const getAllGenres = async (options: GetAllGenresOptions, trx: DB | DBTransaction = db) => {
  const { genreIds = [], start = 0, end = 0, sortType = 'aToZ' } = options;

  const limit = end - start === 0 ? undefined : end - start;

  const data = await trx.query.genres.findMany({
    where: genreIds && genreIds.length > 0 ? { id: { in: genreIds } } : EmptyFilter,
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
      }
    },
    limit,
    offset: start,
    orderBy: (t) => {
      if (sortType === 'aToZ') return [asc(t.nameCI)];
      if (sortType === 'zToA') return [desc(t.nameCI)];
      if (sortType === 'noOfSongsDescending' || sortType === 'noOfSongsAscending') {
        const songCount = sql`(SELECT COUNT(*) FROM ${genresSongs} WHERE ${genresSongs.genreId} = ${t.id})`;
        const dir =
          sortType === 'noOfSongsDescending' ? sql`${songCount} DESC` : sql`${songCount} ASC`;
        return [dir, asc(t.nameCI)];
      }
      return [];
    }
  });

  return {
    data,
    sortType,
    start,
    end
  };
};

const buildGetGenreWithTitle = (client: DB | DBTransaction, name: string | Placeholder) =>
  client.query.genres.findFirst({
    where: { nameCI: name }
  });

const getGenreWithTitlePrepared = createPreparedQuery((client) =>
  buildGetGenreWithTitle(client, sql.placeholder('name')).prepare('genres_get_with_title')
);

export const getGenreWithTitle = async (name: string, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getGenreWithTitlePrepared().execute({ name })
    : buildGetGenreWithTitle(trx, name);
};

const buildLinkSongToGenre = (
  client: DB | DBTransaction,
  genreId: number | Placeholder,
  songId: number | Placeholder
) => client.insert(genresSongs).values({ genreId, songId });

const linkSongToGenrePrepared = createPreparedQuery((client) =>
  buildLinkSongToGenre(client, sql.placeholder('genreId'), sql.placeholder('songId')).prepare(
    'genres_link_song'
  )
);

export const linkSongToGenre = async (
  genreId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? linkSongToGenrePrepared().execute({ genreId, songId })
    : buildLinkSongToGenre(trx, genreId, songId);
};

const buildUnlinkSongFromGenre = (
  client: DB | DBTransaction,
  genreId: number | Placeholder,
  songId: number | Placeholder
) =>
  client
    .delete(genresSongs)
    .where(and(eq(genresSongs.genreId, genreId), eq(genresSongs.songId, songId)));

const unlinkSongFromGenrePrepared = createPreparedQuery((client) =>
  buildUnlinkSongFromGenre(client, sql.placeholder('genreId'), sql.placeholder('songId')).prepare(
    'genres_unlink_song'
  )
);

/**
 * Unlinks a song from a genre by deleting the relationship in the genresSongs table. This does NOT
 * delete the genre or song themselves - only the relationship between them.
 *
 * @param genreId - The ID of the genre
 * @param songId - The ID of the song
 * @param trx - Database transaction instance (defaults to main db connection)
 * @returns Promise that resolves when the relationship is deleted
 */
export const unlinkSongFromGenre = async (
  genreId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? unlinkSongFromGenrePrepared().execute({ genreId, songId })
    : buildUnlinkSongFromGenre(trx, genreId, songId);
};

export const createGenre = async (
  genre: typeof genres.$inferInsert,
  trx: DB | DBTransaction = db
) => {
  const data = await trx.insert(genres).values(genre).returning();

  return data[0];
};

const buildGetLinkedSongGenre = (
  client: DB | DBTransaction,
  genreId: number | Placeholder,
  songId: number | Placeholder
) =>
  client
    .select()
    .from(genresSongs)
    .where(and(eq(genresSongs.genreId, genreId), eq(genresSongs.songId, songId)))
    .limit(1);

const getLinkedSongGenrePrepared = createPreparedQuery((client) =>
  buildGetLinkedSongGenre(client, sql.placeholder('genreId'), sql.placeholder('songId')).prepare(
    'genres_get_linked_song'
  )
);

export const getLinkedSongGenre = async (
  genreId: number,
  songId: number,
  trx: DB | DBTransaction = db
) => {
  const data =
    trx === db
      ? await getLinkedSongGenrePrepared().execute({ genreId, songId })
      : await buildGetLinkedSongGenre(trx, genreId, songId);

  return data.at(0);
};

export const getGenreByName = async (name: string, trx: DB | DBTransaction = db) => {
  return getGenreWithTitle(name, trx);
};

const buildGetGenreSongIds = (client: DB | DBTransaction, genreId: number | Placeholder) =>
  client
    .select({ songId: genresSongs.songId })
    .from(genresSongs)
    .where(eq(genresSongs.genreId, genreId));

const getGenreSongIdsPrepared = createPreparedQuery((client) =>
  buildGetGenreSongIds(client, sql.placeholder('genreId')).prepare('genres_get_song_ids')
);

export const getGenreSongIds = async (genreId: number, trx: DB | DBTransaction = db) => {
  const data =
    trx === db
      ? await getGenreSongIdsPrepared().execute({ genreId })
      : await buildGetGenreSongIds(trx, genreId);

  return data.map((row) => row.songId);
};

const buildDeleteGenre = (client: DB | DBTransaction, genreId: number | Placeholder) =>
  client.delete(genres).where(eq(genres.id, genreId));

const deleteGenrePrepared = createPreparedQuery((client) =>
  buildDeleteGenre(client, sql.placeholder('genreId')).prepare('genres_delete')
);

/**
 * Deletes a genre from the database.
 *
 * **Cascade Behavior:**
 *
 * - All entries in `genresSongs` linking this genre to songs are automatically deleted (ON DELETE
 *   CASCADE)
 * - All entries in `artworksGenres` linking this genre to artworks are automatically deleted (ON
 *   DELETE CASCADE)
 *
 * **Important:** This function should only be called after verifying the genre has no remaining
 * songs. Use `getGenreSongIds()` to check before deletion to prevent data inconsistency.
 *
 * @param genreId - The ID of the genre to delete
 * @param trx - Database transaction instance (defaults to main db connection)
 * @returns Promise that resolves when the genre is deleted
 */
export const deleteGenre = async (genreId: number, trx: DB | DBTransaction = db) => {
  return trx === db ? deleteGenrePrepared().execute({ genreId }) : buildDeleteGenre(trx, genreId);
};
