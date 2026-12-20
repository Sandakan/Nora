import { db } from '@db/db';
import { albums, albumsSongs, artists, artistsSongs, playEvents, songs } from '@db/schema';
import { timeEnd, timeStart } from '@main/utils/measureTimeUsage';
import { asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';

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

export const isSongWithPathAvailable = async (path: string, trx: DB | DBTransaction = db) => {
  const count = await trx.$count(songs, eq(songs.path, path));

  return count > 0;
};

export const getExistingSongPaths = async (trx: DB | DBTransaction = db): Promise<Set<string>> => {
  const rows = await trx.select({ path: songs.path }).from(songs);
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

export const updateSongMbid = async (
  songId: number,
  mbid: string,
  trx: DB | DBTransaction = db
) => {
  return trx.update(songs).set({ mbid }).where(eq(songs.id, songId));
};

export const getSongsRelativeToFolder = async (
  folderPathOrId: string | number,
  options = {
    skipBlacklistedFolders: false,
    skipBlacklistedSongs: false
  },
  trx: DB | DBTransaction = db
) => {
  const folder = await trx.query.musicFolders.findFirst({
    where: typeof folderPathOrId === 'string' ? { path: folderPathOrId } : { id: folderPathOrId },
    columns: { id: true, isBlacklisted: true },
    with: {
      songs: {
        columns: { id: true, path: true, isBlacklisted: true }
      }
    }
  });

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

export type GetNonNullSongReturnType = NonNullable<Awaited<ReturnType<typeof getSongById>>>;
export const getSongById = async (songId: number, trx: DB | DBTransaction = db) => {
  const song = await trx.query.songs.findFirst({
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
  return song;
};

export const getSongByPath = async (path: string, trx: DB | DBTransaction = db) => {
  const song = await trx.query.songs.findFirst({
    where: { path },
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
  return song;
};

export const updateSongByPath = async (
  path: string,
  song: Partial<typeof songs.$inferInsert>,
  trx: DB | DBTransaction = db
) => {
  const updatedSong = await trx.update(songs).set(song).where(eq(songs.path, path)).returning();
  return updatedSong;
};

export const searchSongs = async (keyword: string, trx: DB | DBTransaction = db) => {
  const data = await trx.query.songs.findMany({
    where: { title: { ilike: `%${keyword}%` } },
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

export const getPlayableSongById = async (songId: number, trx: DB | DBTransaction = db) => {
  const song = await trx.query.songs.findFirst({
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
  return song;
};

export const getSongsInPathList = async (songPaths: string[], trx: DB | DBTransaction = db) => {
  if (songPaths.length === 0) return [];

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

export const getSongIdFromSongPath = async (path: string, trx: DB | DBTransaction = db) => {
  const song = await trx.query.songs.findFirst({
    where: { path },
    columns: { id: true }
  });
  return song?.id ?? null;
};

export const getSongByIdForSongMetadata = async (songId: number, trx: DB | DBTransaction = db) => {
  const song = await trx.query.songs.findFirst({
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
  return song;
};

export const removeSongById = async (songId: number, trx: DB | DBTransaction = db) => {
  await trx.delete(songs).where(eq(songs.id, songId));
};

export const updateSongModifiedAtByPath = async (
  songPath: string,
  modifiedAt: Date,
  trx: DB | DBTransaction = db
) => {
  await trx.update(songs).set({ fileModifiedAt: modifiedAt }).where(eq(songs.path, songPath));
};
