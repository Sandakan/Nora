import { db } from '@db/db';
import { createPreparedQuery } from '@db/prepared';
import { albums, artists, genres, playlists, songs } from '@db/schema';
import { timeEnd, timeStart } from '@main/utils/measureTimeUsage';
import { asc, ilike, sql, type Placeholder } from 'drizzle-orm';

type SearchOptions = { keyword: string; isSimilaritySearchEnabled: boolean };

const buildSearchSongsByName = (
  client: DB | DBTransaction,
  keyword: string | Placeholder,
  isSimilaritySearchEnabled: boolean
) =>
  client.query.songs.findMany({
    where: { RAW: (t, { sql: sqlTag }) => sqlTag`${t.titleCI} % ${keyword}` }, // % operator with citext
    orderBy: (t) =>
      isSimilaritySearchEnabled ? sql`similarity(${t.titleCI}, ${keyword}) DESC` : [asc(t.title)],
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

const searchSongsSimilarityPrepared = createPreparedQuery((client) =>
  buildSearchSongsByName(client, sql.placeholder('keyword'), true).prepare(
    'search_songs_by_name_similarity'
  )
);
const searchSongsAlphaPrepared = createPreparedQuery((client) =>
  buildSearchSongsByName(client, sql.placeholder('keyword'), false).prepare(
    'search_songs_by_name_alpha'
  )
);

export const searchSongsByName = async (options: SearchOptions, trx: DB | DBTransaction = db) => {
  const { keyword, isSimilaritySearchEnabled } = options;
  const timer = timeStart();

  const results =
    trx === db
      ? await (
          isSimilaritySearchEnabled ? searchSongsSimilarityPrepared() : searchSongsAlphaPrepared()
        ).execute({ keyword })
      : await buildSearchSongsByName(trx, keyword, isSimilaritySearchEnabled);

  timeEnd(timer, 'Search Songs');
  return results;
};

const buildSearchArtistsByName = (
  client: DB | DBTransaction,
  keyword: string | Placeholder,
  isSimilaritySearchEnabled: boolean
) =>
  client.query.artists.findMany({
    where: { RAW: (t, { sql: sqlTag }) => sqlTag`${t.nameCI} % ${keyword}` }, // % operator with citext
    orderBy: (t) =>
      isSimilaritySearchEnabled ? sql`similarity(${t.nameCI}, ${keyword}) DESC` : [asc(t.name)],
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

const searchArtistsSimilarityPrepared = createPreparedQuery((client) =>
  buildSearchArtistsByName(client, sql.placeholder('keyword'), true).prepare(
    'search_artists_by_name_similarity'
  )
);
const searchArtistsAlphaPrepared = createPreparedQuery((client) =>
  buildSearchArtistsByName(client, sql.placeholder('keyword'), false).prepare(
    'search_artists_by_name_alpha'
  )
);

export const searchArtistsByName = async (options: SearchOptions, trx: DB | DBTransaction = db) => {
  const { keyword, isSimilaritySearchEnabled } = options;
  const timer = timeStart();

  const results =
    trx === db
      ? await (
          isSimilaritySearchEnabled
            ? searchArtistsSimilarityPrepared()
            : searchArtistsAlphaPrepared()
        ).execute({ keyword })
      : await buildSearchArtistsByName(trx, keyword, isSimilaritySearchEnabled);

  timeEnd(timer, 'Search Artists');
  return results;
};

const buildSearchAlbumsByName = (
  client: DB | DBTransaction,
  keyword: string | Placeholder,
  isSimilaritySearchEnabled: boolean
) =>
  client.query.albums.findMany({
    where: { RAW: (t, { sql: sqlTag }) => sqlTag`${t.titleCI} % ${keyword}` }, // % operator with citext
    orderBy: (t) =>
      isSimilaritySearchEnabled ? sql`similarity(${t.titleCI}, ${keyword}) DESC` : [asc(t.title)],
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

const searchAlbumsSimilarityPrepared = createPreparedQuery((client) =>
  buildSearchAlbumsByName(client, sql.placeholder('keyword'), true).prepare(
    'search_albums_by_name_similarity'
  )
);
const searchAlbumsAlphaPrepared = createPreparedQuery((client) =>
  buildSearchAlbumsByName(client, sql.placeholder('keyword'), false).prepare(
    'search_albums_by_name_alpha'
  )
);

export const searchAlbumsByName = async (options: SearchOptions, trx: DB | DBTransaction = db) => {
  const { keyword, isSimilaritySearchEnabled } = options;
  const timer = timeStart();

  const results =
    trx === db
      ? await (
          isSimilaritySearchEnabled ? searchAlbumsSimilarityPrepared() : searchAlbumsAlphaPrepared()
        ).execute({ keyword })
      : await buildSearchAlbumsByName(trx, keyword, isSimilaritySearchEnabled);

  timeEnd(timer, 'Search Albums');
  return results;
};

const buildSearchPlaylistsByName = (
  client: DB | DBTransaction,
  keyword: string | Placeholder,
  isSimilaritySearchEnabled: boolean
) =>
  client.query.playlists.findMany({
    where: { RAW: (t, { sql: sqlTag }) => sqlTag`${t.nameCI} % ${keyword}` }, // % operator with citext
    orderBy: (t) =>
      isSimilaritySearchEnabled ? sql`similarity(${t.nameCI}, ${keyword}) DESC` : [asc(t.name)],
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
    }
  });

const searchPlaylistsSimilarityPrepared = createPreparedQuery((client) =>
  buildSearchPlaylistsByName(client, sql.placeholder('keyword'), true).prepare(
    'search_playlists_by_name_similarity'
  )
);
const searchPlaylistsAlphaPrepared = createPreparedQuery((client) =>
  buildSearchPlaylistsByName(client, sql.placeholder('keyword'), false).prepare(
    'search_playlists_by_name_alpha'
  )
);

export const searchPlaylistsByName = async (
  options: SearchOptions,
  trx: DB | DBTransaction = db
) => {
  const { keyword, isSimilaritySearchEnabled } = options;
  const timer = timeStart();

  const results =
    trx === db
      ? await (
          isSimilaritySearchEnabled
            ? searchPlaylistsSimilarityPrepared()
            : searchPlaylistsAlphaPrepared()
        ).execute({ keyword })
      : await buildSearchPlaylistsByName(trx, keyword, isSimilaritySearchEnabled);

  timeEnd(timer, 'Search Playlists');
  return results;
};

const buildSearchGenresByName = (
  client: DB | DBTransaction,
  keyword: string | Placeholder,
  isSimilaritySearchEnabled: boolean
) =>
  client.query.genres.findMany({
    where: { RAW: (t, { sql: sqlTag }) => sqlTag`${t.nameCI} % ${keyword}` }, // % operator with citext
    orderBy: (t) =>
      isSimilaritySearchEnabled ? sql`similarity(${t.nameCI}, ${keyword}) DESC` : [asc(t.name)],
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
    }
  });

const searchGenresSimilarityPrepared = createPreparedQuery((client) =>
  buildSearchGenresByName(client, sql.placeholder('keyword'), true).prepare(
    'search_genres_by_name_similarity'
  )
);
const searchGenresAlphaPrepared = createPreparedQuery((client) =>
  buildSearchGenresByName(client, sql.placeholder('keyword'), false).prepare(
    'search_genres_by_name_alpha'
  )
);

export const searchGenresByName = async (options: SearchOptions, trx: DB | DBTransaction = db) => {
  const { keyword, isSimilaritySearchEnabled } = options;
  const timer = timeStart();

  const results =
    trx === db
      ? await (
          isSimilaritySearchEnabled ? searchGenresSimilarityPrepared() : searchGenresAlphaPrepared()
        ).execute({ keyword })
      : await buildSearchGenresByName(trx, keyword, isSimilaritySearchEnabled);

  timeEnd(timer, 'Search Genres');
  return results;
};

const getSongSearchPreparedQuery = createPreparedQuery((client) =>
  client
    .selectDistinct({ title: songs.title })
    .from(songs)
    .where(ilike(songs.title, sql.placeholder('query')))
    .limit(sql.placeholder('limit'))
    .prepare('search_songs')
);
const getArtistSearchPreparedQuery = createPreparedQuery((client) =>
  client
    .selectDistinct({ name: artists.name })
    .from(artists)
    .where(ilike(artists.name, sql.placeholder('query')))
    .limit(sql.placeholder('limit'))
    .prepare('search_artists')
);
const getAlbumSearchPreparedQuery = createPreparedQuery((client) =>
  client
    .selectDistinct({ title: albums.title })
    .from(albums)
    .where(ilike(albums.title, sql.placeholder('query')))
    .limit(sql.placeholder('limit'))
    .prepare('search_albums')
);
const getPlaylistSearchPreparedQuery = createPreparedQuery((client) =>
  client
    .selectDistinct({ name: playlists.name })
    .from(playlists)
    .where(ilike(playlists.name, sql.placeholder('query')))
    .limit(sql.placeholder('limit'))
    .prepare('search_playlists')
);
const getGenreSearchPreparedQuery = createPreparedQuery((client) =>
  client
    .selectDistinct({ name: genres.name })
    .from(genres)
    .where(ilike(genres.name, sql.placeholder('query')))
    .limit(sql.placeholder('limit'))
    .prepare('search_genres')
);

export const searchForAvailableResults = async (query: string, limit = 5) => {
  const likeQuery = `%${query}%`;

  const timer = timeStart();
  const songResults = getSongSearchPreparedQuery()
    .execute({ query: likeQuery, limit })
    .then((x) => x.map((song) => song.title));

  const artistResults = getArtistSearchPreparedQuery()
    .execute({ query: likeQuery, limit })
    .then((x) => x.map((artist) => artist.name));

  const albumResults = getAlbumSearchPreparedQuery()
    .execute({ query: likeQuery, limit })
    .then((x) => x.map((album) => album.title));

  const playlistResults = getPlaylistSearchPreparedQuery()
    .execute({ query: likeQuery, limit })
    .then((x) => x.map((playlist) => playlist.name));

  const genreResults = getGenreSearchPreparedQuery()
    .execute({ query: likeQuery, limit })
    .then((x) => x.map((genre) => genre.name));

  const results = await Promise.all([
    songResults,
    artistResults,
    albumResults,
    playlistResults,
    genreResults
  ]);

  timeEnd(timer, 'Search Available Results');

  const prepareTimer = timeStart();

  const flattenResults = results.flat();
  const uniqueResults = Array.from(new Set(flattenResults));

  timeEnd(prepareTimer, 'Prepare Unique Results');

  return uniqueResults;
};
