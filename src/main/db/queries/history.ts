import { db } from '@db/db';
import { createPreparedQuery } from '@db/prepared';
import { asc, desc, eq, max, sql, type Placeholder } from 'drizzle-orm';

import { playHistory } from '../schema';
import { buildSongOrderBy } from './songs';

const buildAddSongToPlayHistory = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client.insert(playHistory).values({ songId });

const addSongToPlayHistoryPrepared = createPreparedQuery((client) =>
  buildAddSongToPlayHistory(client, sql.placeholder('songId')).prepare('history_add_song')
);

export const addSongToPlayHistory = async (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? addSongToPlayHistoryPrepared().execute({ songId })
    : buildAddSongToPlayHistory(trx, songId);
};

const buildGetSongPlayHistory = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client
    .select()
    .from(playHistory)
    .where(eq(playHistory.songId, songId))
    .orderBy(desc(playHistory.createdAt));

const getSongPlayHistoryPrepared = createPreparedQuery((client) =>
  buildGetSongPlayHistory(client, sql.placeholder('songId')).prepare(
    'history_get_song_play_history'
  )
);

export const getSongPlayHistory = async (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getSongPlayHistoryPrepared().execute({ songId })
    : buildGetSongPlayHistory(trx, songId);
};

export const getAllSongsInHistory = async (
  sortType?: SongSortTypes,
  paginatingData?: PaginatingData,
  trx: DB | DBTransaction = db
) => {
  const { start = 0, end = 0 } = paginatingData || {};

  const limit = end - start === 0 ? undefined : end - start;

  const isRecentPlayOrder =
    !sortType ||
    sortType === 'addedOrder' ||
    sortType === 'dateAddedDescending' ||
    sortType === 'dateAddedAscending';

  if (isRecentPlayOrder) {
    const isAscending = sortType === 'dateAddedAscending';
    const baseQuery = trx
      .select({
        songId: playHistory.songId,
        lastPlayed: max(playHistory.createdAt).as('last_played')
      })
      .from(playHistory)
      .groupBy(playHistory.songId)
      .orderBy(isAscending ? asc(max(playHistory.createdAt)) : desc(max(playHistory.createdAt)));

    const withLimit = typeof limit === 'number' ? baseQuery.limit(limit) : baseQuery;
    const withOffset = typeof start === 'number' && start > 0 ? withLimit.offset(start) : withLimit;

    const recentHistory = await withOffset;

    const orderedSongIds = recentHistory
      .map((r) => r.songId)
      .filter((id): id is number => typeof id === 'number');

    if (orderedSongIds.length === 0) {
      return {
        data: [],
        sortType,
        filterType: 'notSelected',
        start,
        end
      };
    }

    const songsData = await trx.query.songs.findMany({
      where: { id: { in: orderedSongIds } },
      with: {
        artists: {
          with: {
            artist: {
              columns: { id: true, name: true }
            }
          }
        },
        albums: {
          with: {
            album: {
              columns: { id: true, title: true },
              with: {
                artists: {
                  with: {
                    artist: {
                      columns: { id: true, name: true }
                    }
                  }
                }
              }
            }
          }
        },
        genres: {
          with: {
            genre: {
              columns: { id: true, name: true }
            }
          }
        },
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
        playlists: {
          with: {
            playlist: {
              columns: { id: true, name: true }
            }
          }
        }
      }
    });

    const songMap = new Map(songsData.map((s) => [s.id, s]));
    const data = orderedSongIds
      .map((id) => songMap.get(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));

    return {
      data,
      sortType,
      filterType: 'notSelected',
      start,
      end
    };
  }

  const data = await trx.query.songs.findMany({
    where: {
      RAW: (t, { exists }) =>
        exists(trx.select().from(playHistory).where(eq(playHistory.songId, t.id)))
    },
    with: {
      artists: {
        with: {
          artist: {
            columns: { id: true, name: true }
          }
        }
      },
      albums: {
        with: {
          album: {
            columns: { id: true, title: true },
            with: {
              artists: {
                with: {
                  artist: {
                    columns: { id: true, name: true }
                  }
                }
              }
            }
          }
        }
      },
      genres: {
        with: {
          genre: {
            columns: { id: true, name: true }
          }
        }
      },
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
      playlists: {
        with: {
          playlist: {
            columns: { id: true, name: true }
          }
        }
      }
    },
    orderBy: (t) => buildSongOrderBy(sortType, t, [desc(t.createdAt)]),
    limit: limit,
    offset: start
  });

  return {
    data,
    sortType,
    filterType: 'notSelected',
    start,
    end
  };
};

const buildClearFullSongHistory = (client: DB | DBTransaction) => client.delete(playHistory);

const clearFullSongHistoryPrepared = createPreparedQuery((client) =>
  buildClearFullSongHistory(client).prepare('history_clear_all')
);

export const clearFullSongHistory = async (trx: DB | DBTransaction = db) => {
  return trx === db ? clearFullSongHistoryPrepared().execute() : buildClearFullSongHistory(trx);
};
