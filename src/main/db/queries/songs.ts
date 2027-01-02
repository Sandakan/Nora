import { db } from '@db/db';
import { createPreparedQuery } from '@db/prepared';
import { albums, albumsSongs, artists, artistsSongs, playEvents, songs } from '@db/schema';
import { timeEnd, timeStart } from '@main/utils/measureTimeUsage';
import { asc, count, desc, eq, inArray, sql, type Placeholder, type SQL } from 'drizzle-orm';

type SongsTable = typeof songs;

/**
 * Builds SQL ORDER BY clauses for any `SongSortTypes` variant. Shared across `getAllSongs`,
 * `getAllSongsInFavorite`, and `getAllSongsInHistory`.
 */
export const buildSongOrderBy = (
  sortType: SongSortTypes | undefined,
  t: SongsTable,
  trailingOrders: SQL[] = [],
  addedOrderOverride?: SQL[]
): SQL[] => {
  if (sortType === 'aToZ') return [asc(t.titleCI), ...trailingOrders];
  if (sortType === 'zToA') return [desc(t.titleCI), ...trailingOrders];
  if (sortType === 'releasedYearAscending')
    return [sql`${t.year} ASC NULLS LAST`, asc(t.titleCI), ...trailingOrders];
  if (sortType === 'releasedYearDescending')
    return [sql`${t.year} DESC NULLS LAST`, asc(t.titleCI), ...trailingOrders];
  if (sortType === 'trackNoAscending')
    return [sql`${t.trackNumber} ASC NULLS LAST`, asc(t.titleCI), ...trailingOrders];
  if (sortType === 'trackNoDescending')
    return [sql`${t.trackNumber} DESC NULLS LAST`, asc(t.titleCI), ...trailingOrders];
  if (sortType === 'dateAddedAscending')
    return [asc(t.fileCreatedAt), asc(t.createdAt), asc(t.titleCI), ...trailingOrders];
  if (sortType === 'dateAddedDescending')
    return [desc(t.fileCreatedAt), desc(t.createdAt), asc(t.titleCI), ...trailingOrders];
  if (sortType === 'dateModifiedAscending')
    return [asc(t.fileModifiedAt), asc(t.titleCI), ...trailingOrders];
  if (sortType === 'dateModifiedDescending')
    return [desc(t.fileModifiedAt), asc(t.titleCI), ...trailingOrders];
  if (sortType === 'addedOrder')
    return addedOrderOverride ?? [desc(t.createdAt), asc(t.titleCI), ...trailingOrders];
  if (sortType === 'customOrder') return addedOrderOverride ?? trailingOrders;
  if (sortType === 'mostSkipped') return [desc(t.skipCount), asc(t.titleCI), ...trailingOrders];
  if (sortType === 'leastSkipped') return [asc(t.skipCount), asc(t.titleCI), ...trailingOrders];
  if (sortType === 'allTimeMostListened' || sortType === 'allTimeLeastListened') {
    const playCount = sql`(SELECT COUNT(*) FROM ${playEvents} WHERE ${playEvents.songId} = ${t.id})`;
    const dir = sortType === 'allTimeMostListened' ? sql`${playCount} DESC` : sql`${playCount} ASC`;
    return [dir, asc(t.titleCI), ...trailingOrders];
  }
  if (sortType === 'monthlyMostListened' || sortType === 'monthlyLeastListened') {
    const monthlyCount = sql`(SELECT COUNT(*) FROM ${playEvents} WHERE ${playEvents.songId} = ${t.id} AND ${playEvents.createdAt} >= NOW() - INTERVAL '30 days')`;
    const dir =
      sortType === 'monthlyMostListened' ? sql`${monthlyCount} DESC` : sql`${monthlyCount} ASC`;
    return [dir, asc(t.titleCI), ...trailingOrders];
  }
  if (sortType === 'artistNameAscending' || sortType === 'artistNameDescending') {
    const primaryArtist = sql`(SELECT MIN(${artists.nameCI}) FROM ${artistsSongs} INNER JOIN ${artists} ON ${artists.id} = ${artistsSongs.artistId} WHERE ${artistsSongs.songId} = ${t.id})`;
    const dir =
      sortType === 'artistNameAscending'
        ? sql`${primaryArtist} ASC NULLS LAST`
        : sql`${primaryArtist} DESC NULLS LAST`;
    return [dir, asc(t.titleCI), ...trailingOrders];
  }
  if (sortType === 'albumNameAscending' || sortType === 'albumNameDescending') {
    const primaryAlbum = sql`(SELECT MIN(${albums.titleCI}) FROM ${albumsSongs} INNER JOIN ${albums} ON ${albums.id} = ${albumsSongs.albumId} WHERE ${albumsSongs.songId} = ${t.id})`;
    const dir =
      sortType === 'albumNameAscending'
        ? sql`${primaryAlbum} ASC NULLS LAST`
        : sql`${primaryAlbum} DESC NULLS LAST`;
    return [dir, asc(t.titleCI), ...trailingOrders];
  }
  if (sortType === 'blacklistedSongs')
    return [desc(t.isBlacklisted), asc(t.titleCI), ...trailingOrders];
  if (sortType === 'whitelistedSongs')
    return [asc(t.isBlacklisted), asc(t.titleCI), ...trailingOrders];

  return trailingOrders;
};

const buildIsSongWithPathAvailable = (client: DB | DBTransaction, path: string | Placeholder) =>
  client.select({ count: count() }).from(songs).where(eq(songs.path, path));

const isSongWithPathAvailablePrepared = createPreparedQuery((client) =>
  buildIsSongWithPathAvailable(client, sql.placeholder('path')).prepare(
    'songs_is_with_path_available'
  )
);

export const isSongWithPathAvailable = async (path: string, trx: DB | DBTransaction = db) => {
  const rows =
    trx === db
      ? await isSongWithPathAvailablePrepared().execute({ path })
      : await buildIsSongWithPathAvailable(trx, path);

  return (rows[0]?.count ?? 0) > 0;
};

const buildGetExistingSongPaths = (client: DB | DBTransaction) =>
  client.select({ path: songs.path }).from(songs);

const getExistingSongPathsPrepared = createPreparedQuery((client) =>
  buildGetExistingSongPaths(client).prepare('songs_get_existing_paths')
);

export const getExistingSongPaths = async (trx: DB | DBTransaction = db): Promise<Set<string>> => {
  const rows =
    trx === db
      ? await getExistingSongPathsPrepared().execute()
      : await buildGetExistingSongPaths(trx);
  return new Set(rows.map((row) => row.path));
};

export const saveSong = async (data: typeof songs.$inferInsert, trx: DB | DBTransaction = db) => {
  const res = await trx.insert(songs).values(data).returning();
  return res[0];
};

export const updateSongBasicFields = async (
  songId: number,
  data: Partial<Pick<typeof songs.$inferInsert, 'title' | 'year' | 'trackNumber'>>,
  trx: DB | DBTransaction = db
) => {
  const res = await trx
    .update(songs)
    .set({
      title: data.title,
      year: data.year || null,
      trackNumber: data.trackNumber || null
    })
    .where(eq(songs.id, songId))
    .returning();

  return res[0];
};

const buildUpdateSongMbid = (
  client: DB | DBTransaction,
  songId: number | Placeholder,
  mbid: string | Placeholder,
  updatedAt: Date | Placeholder
) => client.update(songs).set({ mbid, updatedAt }).where(eq(songs.id, songId));

const updateSongMbidPrepared = createPreparedQuery((client) =>
  buildUpdateSongMbid(
    client,
    sql.placeholder('songId'),
    sql.placeholder('mbid'),
    sql.placeholder('updatedAt')
  ).prepare('songs_update_mbid')
);

export const updateSongMbid = async (
  songId: number,
  mbid: string,
  trx: DB | DBTransaction = db
) => {
  const updatedAt = new Date();
  return trx === db
    ? updateSongMbidPrepared().execute({ songId, mbid, updatedAt })
    : buildUpdateSongMbid(trx, songId, mbid, updatedAt);
};

const folderSongsSelect = {
  columns: { id: true, isBlacklisted: true },
  with: {
    songs: {
      columns: { id: true, path: true, isBlacklisted: true }
    }
  }
} as const;

const buildGetFolderByPathForSongs = (client: DB | DBTransaction, path: string | Placeholder) =>
  client.query.musicFolders.findFirst({
    where: { path },
    ...folderSongsSelect
  });

const buildGetFolderByIdForSongs = (client: DB | DBTransaction, id: number | Placeholder) =>
  client.query.musicFolders.findFirst({
    where: { id },
    ...folderSongsSelect
  });

const getFolderByPathForSongsPrepared = createPreparedQuery((client) =>
  buildGetFolderByPathForSongs(client, sql.placeholder('path')).prepare(
    'songs_get_relative_to_folder_by_path'
  )
);

const getFolderByIdForSongsPrepared = createPreparedQuery((client) =>
  buildGetFolderByIdForSongs(client, sql.placeholder('id')).prepare(
    'songs_get_relative_to_folder_by_id'
  )
);

export const getSongsRelativeToFolder = async (
  folderPathOrId: string | number,
  options = {
    skipBlacklistedFolders: false,
    skipBlacklistedSongs: false
  },
  trx: DB | DBTransaction = db
) => {
  const folder =
    typeof folderPathOrId === 'string'
      ? trx === db
        ? await getFolderByPathForSongsPrepared().execute({ path: folderPathOrId })
        : await buildGetFolderByPathForSongs(trx, folderPathOrId)
      : trx === db
        ? await getFolderByIdForSongsPrepared().execute({ id: folderPathOrId })
        : await buildGetFolderByIdForSongs(trx, folderPathOrId);

  if (!folder) return [];

  // Check if folder is blacklisted
  if (options?.skipBlacklistedFolders && folder.isBlacklisted) return [];

  // Filter out blacklisted songs if needed
  if (options?.skipBlacklistedSongs) {
    return folder.songs.filter((song) => !song.isBlacklisted);
  }

  return folder.songs;
};

export async function getSongsInFolders(
  folderIds: number[],
  options?: {
    skipBlacklistedSongs?: boolean;
    skipBlacklistedFolders?: boolean;
  },
  trx: DB | DBTransaction = db
) {
  if (folderIds.length === 0) return [];

  let validFolderIds = folderIds;

  // Filter out blacklisted folders if needed
  if (options?.skipBlacklistedFolders) {
    const blacklistedFolders = await trx.query.musicFolders.findMany({
      where: { id: { in: folderIds }, isBlacklisted: true },
      columns: { id: true }
    });

    validFolderIds = folderIds.filter((id) => !blacklistedFolders.some((bf) => bf.id === id));

    if (validFolderIds.length === 0) return [];
  }

  // Query the songs
  const result = await trx.query.songs.findMany({
    where: {
      folderId: { in: validFolderIds },
      isBlacklisted: options?.skipBlacklistedSongs ?? false
    }
  });

  return result;
}

export type GetAllSongsReturnType = Awaited<ReturnType<typeof getAllSongs>>['data'];
const defaultGetAllSongsOptions = {
  songIds: [] as number[],
  start: 0,
  end: 0,
  filterType: 'notSelected' as SongFilterTypes,
  sortType: 'aToZ' as SongSortTypes,
  preserveIdOrder: false
};
export type GetAllSongsOptions = Partial<typeof defaultGetAllSongsOptions>;

export const getAllSongs = async (
  options: GetAllSongsOptions = defaultGetAllSongsOptions,
  trx: DB | DBTransaction = db
) => {
  const {
    start = 0,
    end = 0,
    filterType = 'notSelected',
    sortType = 'aToZ',
    songIds = [],
    preserveIdOrder = false
  } = options;

  const limit = end - start === 0 ? undefined : end - start;

  const timer = timeStart();
  // Fetch all songs with their relations
  const songsData = await trx.query.songs.findMany({
    where: {
      ...(songIds && songIds.length > 0 ? { id: { in: songIds } } : {}),
      ...(filterType === 'favorites'
        ? { reaction: 'liked' }
        : filterType === 'nonFavorites'
          ? { reaction: { in: ['neutral', 'disliked'] } }
          : filterType === 'dislikedSongs'
            ? { reaction: 'disliked' }
            : filterType === 'nonDislikedSongs'
              ? { reaction: { in: ['neutral', 'liked'] } }
              : {}),
      ...(filterType === 'blacklistedSongs' || filterType === 'whitelistedSongs'
        ? { isBlacklisted: filterType === 'blacklistedSongs' }
        : {})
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
    orderBy: (t) => buildSongOrderBy(sortType, t),
    offset: start,
    limit: limit
  });
  timeEnd(timer);

  // If preserveIdOrder is true, sort the results to match the input songIds order
  let sortedData = songsData;
  if (preserveIdOrder && songIds.length > 0) {
    const idToIndex = new Map(songIds.map((id, index) => [id, index]));
    sortedData = songsData.sort((a, b) => {
      const indexA = idToIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const indexB = idToIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return indexA - indexB;
    });
  }

  return {
    data: sortedData,
    sortType,
    filterType,
    start,
    end
  };
};

const buildGetSongById = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client.query.songs.findFirst({
    where: { id: songId },
    with: {
      artists: {
        with: {
          artist: {
            columns: { id: true, name: true, mbid: true }
          }
        }
      },
      albums: {
        with: {
          album: {
            columns: { id: true, title: true, mbid: true },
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

const getSongByIdPrepared = createPreparedQuery((client) =>
  buildGetSongById(client, sql.placeholder('songId')).prepare('songs_get_by_id')
);

export type GetNonNullSongReturnType = NonNullable<Awaited<ReturnType<typeof getSongById>>>;
export const getSongById = async (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db ? getSongByIdPrepared().execute({ songId }) : buildGetSongById(trx, songId);
};

const songDefaultRelations = {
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
} as const;

const buildGetSongByPath = (client: DB | DBTransaction, path: string | Placeholder) =>
  client.query.songs.findFirst({
    where: { path },
    with: songDefaultRelations
  });

const getSongByPathPrepared = createPreparedQuery((client) =>
  buildGetSongByPath(client, sql.placeholder('path')).prepare('songs_get_by_path')
);

export const getSongByPath = async (path: string, trx: DB | DBTransaction = db) => {
  return trx === db ? getSongByPathPrepared().execute({ path }) : buildGetSongByPath(trx, path);
};

export const updateSongByPath = async (
  path: string,
  song: Partial<typeof songs.$inferInsert>,
  trx: DB | DBTransaction = db
) => {
  const updatedSong = await trx.update(songs).set(song).where(eq(songs.path, path)).returning();
  return updatedSong;
};

const buildSearchSongs = (client: DB | DBTransaction, pattern: string | Placeholder) =>
  client.query.songs.findMany({
    where: { title: { ilike: pattern } },
    with: songDefaultRelations
  });

const searchSongsPrepared = createPreparedQuery((client) =>
  buildSearchSongs(client, sql.placeholder('pattern')).prepare('songs_search_by_title')
);

export const searchSongs = async (keyword: string, trx: DB | DBTransaction = db) => {
  const pattern = `%${keyword}%`;
  return trx === db ? searchSongsPrepared().execute({ pattern }) : buildSearchSongs(trx, pattern);
};

export const getSongsByNames = async (songNames: string[], trx: DB | DBTransaction = db) => {
  if (songNames.length === 0) return [];

  const data = await trx.query.songs.findMany({
    where: { title: { in: songNames } },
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
  return data;
};

export const getSongReactions = async (songIds: number[], trx: DB | DBTransaction = db) => {
  if (songIds.length === 0) return [];

  const data = await trx
    .select({ id: songs.id, reaction: songs.reaction })
    .from(songs)
    .where(inArray(songs.id, songIds));
  return data;
};

export const updateSongReactions = async (
  songIds: number[],
  reaction: SongReaction,
  trx: DB | DBTransaction = db
) => {
  if (songIds.length === 0) return [];

  const data = await trx
    .update(songs)
    .set({ reaction, reactionUpdatedAt: new Date() })
    .where(inArray(songs.id, songIds));
  return data;
};

const buildGetPlayableSongById = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client.query.songs.findFirst({
    where: { id: songId },
    with: {
      artists: {
        with: {
          artist: {
            columns: { id: true, name: true },
            with: {
              artworks: {
                with: {
                  artwork: true
                }
              }
            }
          }
        }
      },
      albums: {
        with: {
          album: {
            columns: { id: true, title: true, year: true }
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
      }
    }
  });

const getPlayableSongByIdPrepared = createPreparedQuery((client) =>
  buildGetPlayableSongById(client, sql.placeholder('songId')).prepare('songs_get_playable_by_id')
);

export const getPlayableSongById = async (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getPlayableSongByIdPrepared().execute({ songId })
    : buildGetPlayableSongById(trx, songId);
};

export const getSongsInPathList = async (songPaths: string[], trx: DB | DBTransaction = db) => {
  if (songPaths.length === 0) return [];

  if (process.platform === 'win32') {
    const lowerPaths = songPaths.map((songPath) => songPath.toLowerCase());
    return trx
      .select({ id: songs.id, path: songs.path })
      .from(songs)
      .where(inArray(sql`lower(${songs.path})`, lowerPaths));
  }

  const data = await trx.query.songs.findMany({
    where: { path: { in: songPaths } },
    columns: { id: true, path: true }
  });
  return data;
};

export const getAllSongsInFavorite = async (
  sortType?: SongSortTypes,
  paginatingData?: PaginatingData,
  trx: DB | DBTransaction = db
) => {
  const { start = 0, end = 0 } = paginatingData || {};

  const limit = end - start === 0 ? undefined : end - start;

  const data = await trx.query.songs.findMany({
    where: { reaction: 'liked' },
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
    orderBy: (t) => {
      const orders: SQL[] = [desc(t.reactionUpdatedAt)];
      return buildSongOrderBy(sortType, t, orders, orders);
    },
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

export const getSongArtworksBySongIds = async (songIds: number[], trx: DB | DBTransaction = db) => {
  if (songIds.length === 0) return [];

  const data = await trx.query.songs.findMany({
    where: { id: { in: songIds } },
    columns: {
      id: true
    },
    with: {
      artworks: {
        with: {
          artwork: true
        }
      }
    }
  });
  return data;
};

const buildGetSongIdFromSongPath = (client: DB | DBTransaction, path: string | Placeholder) =>
  client.query.songs.findFirst({
    where: { path },
    columns: { id: true }
  });

const getSongIdFromSongPathPrepared = createPreparedQuery((client) =>
  buildGetSongIdFromSongPath(client, sql.placeholder('path')).prepare('songs_get_id_from_path')
);

export const getSongIdFromSongPath = async (path: string, trx: DB | DBTransaction = db) => {
  const song =
    trx === db
      ? await getSongIdFromSongPathPrepared().execute({ path })
      : await buildGetSongIdFromSongPath(trx, path);
  return song?.id ?? null;
};

const buildGetSongByIdForSongMetadata = (
  client: DB | DBTransaction,
  songId: number | Placeholder
) =>
  client.query.songs.findFirst({
    where: { id: songId },
    with: {
      artists: {
        with: {
          artist: {
            columns: { id: true, name: true },
            with: {
              artworks: {
                with: {
                  artwork: true
                }
              }
            }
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
                    columns: { id: true, name: true },
                    with: {
                      artworks: {
                        with: {
                          artwork: true
                        }
                      }
                    }
                  }
                }
              },
              artworks: {
                with: {
                  artwork: true
                }
              }
            }
          }
        }
      },
      genres: {
        with: {
          genre: {
            columns: { id: true, name: true },
            with: {
              artworks: {
                with: {
                  artwork: true
                }
              }
            }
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
      }
    }
  });

const getSongByIdForSongMetadataPrepared = createPreparedQuery((client) =>
  buildGetSongByIdForSongMetadata(client, sql.placeholder('songId')).prepare(
    'songs_get_by_id_for_metadata'
  )
);

export const getSongByIdForSongMetadata = async (songId: number, trx: DB | DBTransaction = db) => {
  return trx === db
    ? getSongByIdForSongMetadataPrepared().execute({ songId })
    : buildGetSongByIdForSongMetadata(trx, songId);
};

const buildRemoveSongById = (client: DB | DBTransaction, songId: number | Placeholder) =>
  client.delete(songs).where(eq(songs.id, songId));

const removeSongByIdPrepared = createPreparedQuery((client) =>
  buildRemoveSongById(client, sql.placeholder('songId')).prepare('songs_remove_by_id')
);

export const removeSongById = async (songId: number, trx: DB | DBTransaction = db) => {
  if (trx === db) await removeSongByIdPrepared().execute({ songId });
  else await buildRemoveSongById(trx, songId);
};

const buildUpdateSongModifiedAtByPath = (
  client: DB | DBTransaction,
  path: string | Placeholder,
  fileModifiedAt: Date | Placeholder,
  updatedAt: Date | Placeholder
) => client.update(songs).set({ fileModifiedAt, updatedAt }).where(eq(songs.path, path));

const updateSongModifiedAtByPathPrepared = createPreparedQuery((client) =>
  buildUpdateSongModifiedAtByPath(
    client,
    sql.placeholder('path'),
    sql.placeholder('fileModifiedAt'),
    sql.placeholder('updatedAt')
  ).prepare('songs_update_modified_at_by_path')
);

export const updateSongModifiedAtByPath = async (
  songPath: string,
  modifiedAt: Date,
  trx: DB | DBTransaction = db
) => {
  const updatedAt = new Date();
  if (trx === db)
    await updateSongModifiedAtByPathPrepared().execute({
      path: songPath,
      fileModifiedAt: modifiedAt,
      updatedAt
    });
  else await buildUpdateSongModifiedAtByPath(trx, songPath, modifiedAt, updatedAt);
};
