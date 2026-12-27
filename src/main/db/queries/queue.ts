import { sql } from 'drizzle-orm';

import { createPreparedQuery } from '../prepared';

const getSongRelatedQueueInfoPrepared = createPreparedQuery((client) =>
  client.query.songs
    .findFirst({
      where: { id: sql.placeholder('songId') },
      columns: {
        title: true
      },
      with: {
        artworks: {
          with: {
            artwork: true
          }
        }
      }
    })
    .prepare('queue_get_song_related_info')
);

export const getSongRelatedQueueInfo = async (songId: number) => {
  return getSongRelatedQueueInfoPrepared().execute({ songId });
};

const getArtistRelatedQueueInfoPrepared = createPreparedQuery((client) =>
  client.query.artists
    .findFirst({
      where: { id: sql.placeholder('artistId') },
      columns: {
        name: true
      },
      with: {
        artworks: {
          with: {
            artwork: true
          }
        }
      }
    })
    .prepare('queue_get_artist_related_info')
);

export const getArtistRelatedQueueInfo = async (artistId: number) => {
  return getArtistRelatedQueueInfoPrepared().execute({ artistId });
};

const getAlbumRelatedQueueInfoPrepared = createPreparedQuery((client) =>
  client.query.albums
    .findFirst({
      where: { id: sql.placeholder('albumId') },
      columns: {
        title: true
      },
      with: {
        artworks: {
          with: {
            artwork: true
          }
        }
      }
    })
    .prepare('queue_get_album_related_info')
);

export const getAlbumRelatedQueueInfo = async (albumId: number) => {
  return getAlbumRelatedQueueInfoPrepared().execute({ albumId });
};

const getPlaylistRelatedQueueInfoPrepared = createPreparedQuery((client) =>
  client.query.playlists
    .findFirst({
      where: { id: sql.placeholder('playlistId') },
      columns: {
        name: true
      },
      with: {
        artworks: {
          with: {
            artwork: true
          }
        }
      }
    })
    .prepare('queue_get_playlist_related_info')
);

export const getPlaylistRelatedQueueInfo = async (playlistId: number) => {
  return getPlaylistRelatedQueueInfoPrepared().execute({ playlistId });
};

const getGenreRelatedQueueInfoPrepared = createPreparedQuery((client) =>
  client.query.genres
    .findFirst({
      where: { id: sql.placeholder('genreId') },
      columns: {
        name: true
      },
      with: {
        artworks: {
          with: {
            artwork: true
          }
        }
      }
    })
    .prepare('queue_get_genre_related_info')
);

export const getGenreRelatedQueueInfo = async (genreId: number) => {
  return getGenreRelatedQueueInfoPrepared().execute({ genreId });
};

const getFolderRelatedQueueInfoPrepared = createPreparedQuery((client) =>
  client.query.musicFolders
    .findFirst({
      where: { id: sql.placeholder('folderId') },
      columns: {
        name: true
      }
    })
    .prepare('queue_get_folder_related_info')
);

export const getFolderRelatedQueueInfo = async (folderId: number) => {
  return getFolderRelatedQueueInfoPrepared().execute({ folderId });
};
