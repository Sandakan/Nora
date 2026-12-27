import { count } from 'drizzle-orm';

import { createPreparedQuery } from '../prepared';
import { albums, artists, genres, playlists, songs } from '../schema';

const countSongsPrepared = createPreparedQuery((client) =>
  client.select({ total: count() }).from(songs).prepare('metrics_count_songs')
);
const countArtistsPrepared = createPreparedQuery((client) =>
  client.select({ total: count() }).from(artists).prepare('metrics_count_artists')
);
const countPlaylistsPrepared = createPreparedQuery((client) =>
  client.select({ total: count() }).from(playlists).prepare('metrics_count_playlists')
);
const countAlbumsPrepared = createPreparedQuery((client) =>
  client.select({ total: count() }).from(albums).prepare('metrics_count_albums')
);
const countGenresPrepared = createPreparedQuery((client) =>
  client.select({ total: count() }).from(genres).prepare('metrics_count_genres')
);

export const getDatabaseMetrics = async (): Promise<DatabaseMetrics> => {
  const [[songRow], [artistRow], [playlistRow], [albumRow], [genreRow]] = await Promise.all([
    countSongsPrepared().execute(),
    countArtistsPrepared().execute(),
    countPlaylistsPrepared().execute(),
    countAlbumsPrepared().execute(),
    countGenresPrepared().execute()
  ]);

  return {
    songCount: songRow?.total ?? 0,
    artistCount: artistRow?.total ?? 0,
    playlistCount: playlistRow?.total ?? 0,
    albumCount: albumRow?.total ?? 0,
    genreCount: genreRow?.total ?? 0
  };
};
