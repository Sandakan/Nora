import { SpecialPlaylists } from '@common/playlists.enum';
import { db } from '@db/db';
import { createPreparedQuery } from '@db/prepared';
import { timeEnd, timeStart } from '@main/utils/measureTimeUsage';
import { and, asc, desc, eq, inArray, EmptyFilter, sql, type Placeholder } from 'drizzle-orm';

import { playlistsSongs, playlists, songs, playHistory } from '../schema';

export type GetAllPlaylistsReturnType = Awaited<ReturnType<typeof getAllPlaylists>>;
const defaultGetAllPlaylistsOptions = {
  playlistIds: [] as number[],
  start: 0,
  end: 0,
  sortType: 'aToZ' as PlaylistSortTypes
};
export type GetAllPlaylistsOptions = Partial<typeof defaultGetAllPlaylistsOptions>;

export const getAllPlaylists = async (
  options: GetAllPlaylistsOptions,
  trx: DB | DBTransaction = db
) => {
  const { playlistIds = [], start = 0, end = 0, sortType = 'aToZ' } = options;

  const limit = end - start === 0 ? undefined : end - start;

  const data = await trx.query.playlists.findMany({
    where: playlistIds && playlistIds.length > 0 ? { id: { in: playlistIds } } : EmptyFilter,
    with: {
      songs: { with: { song: { columns: { id: true } } } },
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
    orderBy: (t) => {
      if (sortType === 'aToZ') return [asc(t.nameCI)];
      if (sortType === 'zToA') return [desc(t.nameCI)];
      if (sortType === 'noOfSongsDescending' || sortType === 'noOfSongsAscending') {
        const songCount = sql`(SELECT COUNT(*) FROM ${playlistsSongs} WHERE ${playlistsSongs.playlistId} = ${t.id})`;
        const dir =
          sortType === 'noOfSongsDescending' ? sql`${songCount} DESC` : sql`${songCount} ASC`;
        return [dir, asc(t.nameCI)];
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

const playlistWithDetailsRelations = {
  songs: { with: { song: { columns: { id: true } } } },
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
} as const;

const buildGetPlaylistById = (client: DB | DBTransaction, id: number | Placeholder) =>
  client.query.playlists.findFirst({
    where: { id },
    with: playlistWithDetailsRelations
  });

const getPlaylistByIdPrepared = createPreparedQuery((client) =>
  buildGetPlaylistById(client, sql.placeholder('id')).prepare('playlists_get_by_id')
);

export const getPlaylistById = async (id: number, trx: DB | DBTransaction = db) => {
  return trx === db ? getPlaylistByIdPrepared().execute({ id }) : buildGetPlaylistById(trx, id);
};

const buildGetPlaylistByName = (client: DB | DBTransaction, name: string | Placeholder) =>
  client.query.playlists.findFirst({
    where: { name },
    with: playlistWithDetailsRelations
  });

const getPlaylistByNamePrepared = createPreparedQuery((client) =>
  buildGetPlaylistByName(client, sql.placeholder('name')).prepare('playlists_get_by_name')
);

export const getPlaylistByName = async (name: string, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getPlaylistByNamePrepared().execute({ name })
    : buildGetPlaylistByName(trx, name);
};

export const getFavoritesPlaylist = async (trx: DB | DBTransaction = db) => {
  const timer = timeStart();
  const data = await getPlaylistByName('Favorites', trx);
  timeEnd(timer, 'Time taken to fetch favorites playlist');

  return data;
};

export const getHistoryPlaylist = async (trx: DB | DBTransaction = db) => {
  const timer = timeStart();
  const data = await getPlaylistByName('History', trx);
  timeEnd(timer, 'Time taken to fetch history playlist');

  return data;
};

export const linkSongsWithPlaylist = async (
  songIds: number[],
  playlistId: number,
  trx: DB | DBTransaction = db
) => {
  const records = songIds.map((songId) => ({
    playlistId: playlistId,
    songId: songId
  }));

  await trx.insert(playlistsSongs).values(records);
};

export const unlinkSongsFromPlaylist = async (
  songIds: number[],
  playlistId: number,
  trx: DB | DBTransaction = db
) => {
  await trx
    .delete(playlistsSongs)
    .where(and(inArray(playlistsSongs.songId, songIds), eq(playlistsSongs.playlistId, playlistId)));
};

const buildGetPlaylistWithSongPaths = (
  client: DB | DBTransaction,
  playlistId: number | Placeholder
) =>
  client.query.playlists.findFirst({
    where: { id: playlistId },
    with: {
      songs: { with: { song: { columns: { path: true } } } }
    }
  });

const getPlaylistWithSongPathsPrepared = createPreparedQuery((client) =>
  buildGetPlaylistWithSongPaths(client, sql.placeholder('playlistId')).prepare(
    'playlists_get_with_song_paths'
  )
);

export const getPlaylistWithSongPaths = async (
  playlistId: number,
  trx: DB | DBTransaction = db
) => {
  return trx === db
    ? getPlaylistWithSongPathsPrepared().execute({ playlistId })
    : buildGetPlaylistWithSongPaths(trx, playlistId);
};

const buildGetFavoritesPlaylistWithSongPaths = (client: DB | DBTransaction) =>
  client
    .select({
      path: songs.path
    })
    .from(songs)
    .where(eq(songs.reaction, 'liked'));

const getFavoritesPlaylistWithSongPathsPrepared = createPreparedQuery((client) =>
  buildGetFavoritesPlaylistWithSongPaths(client).prepare('playlists_get_favorites_with_song_paths')
);

export const getFavoritesPlaylistWithSongPaths = async (trx: DB | DBTransaction = db) => {
  const timer = timeStart();
  const favoriteSongs =
    trx === db
      ? await getFavoritesPlaylistWithSongPathsPrepared().execute()
      : await buildGetFavoritesPlaylistWithSongPaths(trx);

  timeEnd(timer, 'Time taken to fetch favorites playlist with song paths');

  return {
    id: SpecialPlaylists.Favorites,
    name: 'Favorites',
    songs: favoriteSongs.map((song) => ({
      song
    }))
  };
};

const buildGetHistoryPlaylistWithSongPaths = (client: DB | DBTransaction) =>
  client
    .select({
      path: songs.path
    })
    .from(playHistory)
    .innerJoin(songs, eq(playHistory.songId, songs.id))
    .orderBy(desc(playHistory.createdAt));

const getHistoryPlaylistWithSongPathsPrepared = createPreparedQuery((client) =>
  buildGetHistoryPlaylistWithSongPaths(client).prepare('playlists_get_history_with_song_paths')
);

export const getHistoryPlaylistWithSongPaths = async (trx: DB | DBTransaction = db) => {
  const timer = timeStart();
  const historySongs =
    trx === db
      ? await getHistoryPlaylistWithSongPathsPrepared().execute()
      : await buildGetHistoryPlaylistWithSongPaths(trx);

  timeEnd(timer, 'Time taken to fetch history playlist with song paths');

  return {
    id: SpecialPlaylists.History,
    name: 'History',
    songs: historySongs.map((record) => ({
      song: { path: record.path }
    }))
  };
};

const buildCreatePlaylist = (client: DB | DBTransaction, name: string | Placeholder) =>
  client.insert(playlists).values({ name }).returning();

const createPlaylistPrepared = createPreparedQuery((client) =>
  buildCreatePlaylist(client, sql.placeholder('name')).prepare('playlists_create')
);

export const createPlaylist = async (name: string, trx: DB | DBTransaction = db) => {
  const [newPlaylist] =
    trx === db
      ? await createPlaylistPrepared().execute({ name })
      : await buildCreatePlaylist(trx, name);

  return newPlaylist;
};

const buildUpdatePlaylistName = (
  client: DB | DBTransaction,
  playlistId: number | Placeholder,
  name: string | Placeholder,
  updatedAt: Date | Placeholder
) => client.update(playlists).set({ name, updatedAt }).where(eq(playlists.id, playlistId));

const updatePlaylistNamePrepared = createPreparedQuery((client) =>
  buildUpdatePlaylistName(
    client,
    sql.placeholder('playlistId'),
    sql.placeholder('name'),
    sql.placeholder('updatedAt')
  ).prepare('playlists_update_name')
);

export const updatePlaylistName = async (
  playlistId: number,
  newName: string,
  trx: DB | DBTransaction = db
) => {
  const updatedAt = new Date();
  return trx === db
    ? updatePlaylistNamePrepared().execute({ playlistId, name: newName, updatedAt })
    : buildUpdatePlaylistName(trx, playlistId, newName, updatedAt);
};

export const deletePlaylists = async (playlistIds: number[], trx: DB | DBTransaction = db) => {
  const data = await trx.delete(playlists).where(inArray(playlists.id, playlistIds));
  return data.affectedRows || 0;
};
