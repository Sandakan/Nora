import path from 'path';

import { db } from './db/db';
import { unlinkSongFromAlbum } from './db/queries/albums';
import { unlinkSongFromArtist } from './db/queries/artists';
import {
  deleteUnreferencedArtworks,
  getArtworkIdsOfSong,
  unlinkAllArtworksFromSong
} from './db/queries/artworks';
import { unlinkSongFromGenre } from './db/queries/genres';
import { getSongByPath, removeSongById } from './db/queries/songs';
import logger from './logger';
import { dataUpdateEvent, sendMessageToRenderer } from './main';
import { removeManagedArtworkFilesByPaths } from './other/artworks';
import { playbackService } from './playback';
import { convertToSongData } from './utils/convert';

export const removeDeletedArtistDataOfSong = async (song: SavableSongData, trx: DBTransaction) => {
  const isArtistRemoved = false;

  if (Array.isArray(song.artists) && song.artists.length > 0) {
    for (let i = 0; i < song.artists.length; i += 1) {
      const songArtist = song.artists[i];

      await unlinkSongFromArtist(Number(songArtist.artistId), Number(song.songId), trx);

      // TODO: Check if the artist has any songs left, if not remove the artist from the artists data.
    }
  }
  return { isArtistRemoved };
};

export const removeDeletedAlbumDataOfSong = async (song: SavableSongData, trx: DBTransaction) => {
  const isAlbumRemoved = false;

  const albumId = song.album?.albumId;
  if (albumId == null) return { isAlbumRemoved };

  await unlinkSongFromAlbum(Number(albumId), Number(song.songId), trx);

  // TODO: Check if the album has any songs left, if not remove the album from the albums data.

  return { isAlbumRemoved };
};

// export const removeDeletedPlaylistDataOfSong = (song: SavableSongData) => {
//   let isPlaylistRemoved = false;
//   if (
//     Array.isArray(playlists) &&
//     playlists.length > 0 &&
//     playlists.some((playlist) => playlist.songs.some((str) => str === song.songId))
//   ) {
//     for (let x = 0; x < playlists.length; x += 1) {
//       if (playlists[x].songs.length > 0 && playlists[x].songs.some((y) => y === song.songId)) {
//         playlists[x].songs.splice(playlists[x].songs.indexOf(song.songId), 1);
//         logger.debug(
//           `Data related to '${song.title}' in playlist '${playlists[x].name}' removed.`,
//           {
//             songId: song.songId,
//             playlistId: playlists[x].playlistId
//           }
//         );
//       } else {
//         logger.debug(`Playlist '${playlists[x].name}' removed because it doesn't have any songs.`, {
//           playlistId: playlists[x].playlistId
//         });
//         isPlaylistRemoved = true;
//       }
//     }
//   }
//   return { isPlaylistRemoved };
// };

export const removeDeletedGenreDataOfSong = async (song: SavableSongData, trx: DBTransaction) => {
  const isGenreRemoved = false;
  if (Array.isArray(song.genres) && song.genres.length > 0) {
    for (let i = 0; i < song.genres.length; i += 1) {
      const songGenre = song.genres[i];

      await unlinkSongFromGenre(Number(songGenre.genreId), Number(song.songId), trx);
    }
  }
  return { isGenreRemoved };
};

export const removeDeletedArtworkDataOfSong = async (song: SavableSongData, trx: DBTransaction) => {
  const songId = Number(song.songId);
  const artworkIds = await getArtworkIdsOfSong(songId, trx);

  if (artworkIds.length === 0) return [];

  await unlinkAllArtworksFromSong(songId, trx);

  return deleteUnreferencedArtworks(
    artworkIds.map((a) => a.artworkId),
    trx
  );
};

// const removeDeletedListeningDataOfSong = async (song: SavableSongData, trx: DBTransaction) => {
//   await deleteSongPlayEvents(Number(song.songId), trx);
//   await deleteSongSeekEvents(Number(song.songId), trx);
//   await deleteSongSkipEvents(Number(song.songId), trx);
// };

const removeSong = async (song: SavableSongData) => {
  logger.debug(`Started the deletion process of the song '${path.basename(song.path)}'`, {
    songId: song.songId,
    path: song.path
  });

  // # No need to delete associated artist data because of foreign key constraints with ON DELETE CASCADE.
  // //   ARTIST DATA UPDATES
  // const updatedArtistData = removeDeletedArtistDataOfSong(artists, song);
  // isArtistRemoved = updatedArtistData.isArtistRemoved;
  // artists = updatedArtistData.updatedArtists;

  // # No need to delete associated album data because of foreign key constraints with ON DELETE CASCADE.
  // //   ALBUM DATA UPDATES
  // const updatedAlbumData = removeDeletedAlbumDataOfSong(albums, song);
  // isAlbumRemoved = updatedAlbumData.isAlbumRemoved;
  // albums = updatedAlbumData.updatedAlbums;

  // # No need to delete associated playlist data because of foreign key constraints with ON DELETE CASCADE.
  // //   PLAYLIST DATA UPDATES
  // const updatedPlaylistData = removeDeletedPlaylistDataOfSong(playlists, song);
  // isPlaylistRemoved = updatedPlaylistData.isPlaylistRemoved;
  // playlists = updatedPlaylistData.updatedPlaylists;

  // # No need to delete associated genre data because of foreign key constraints with ON DELETE CASCADE.
  // //   GENRE DATA UPDATES
  // const updatedGenreData = removeDeletedGenreDataOfSong(genres, song);
  // isGenreRemoved = updatedGenreData.isGenreRemoved;
  // genres = updatedGenreData.updatedGenres;

  // # No need to delete associated listening data because of foreign key constraints with ON DELETE CASCADE.
  // LISTENING DATA UPDATES
  // const { updatedListeningData } = removeDeletedListeningDataOfSong(listeningData, song);
  // listeningData = updatedListeningData;

  //   SONG ARTWORK UPDATES
  const deletedArtworks = await db.transaction(async (trx) => {
    // Only delete artwork rows that are no longer referenced by any other song, album, artist,
    // genre, or playlist so shared content-addressed artworks remain intact.
    const orphaned = await removeDeletedArtworkDataOfSong(song, trx);

    await removeSongById(Number(song.songId), trx);
    return orphaned;
  });

  if (deletedArtworks.length > 0) {
    await removeManagedArtworkFilesByPaths(deletedArtworks.map((a) => a.path)).catch((err) => {
      logger.warn('Failed to unlink orphaned artwork files after removing song.', {
        err,
        songPath: song.path
      });
    });
  }

  logger.debug(`'${path.basename(song.path)}' song removed from the library.`);
  return { song };
};

const removeSongsFromLibrary = async (
  songPaths: string[],
  abortSignal: AbortSignal
): PromiseFunctionReturn => {
  const deletedSongIds: number[] = [];
  for (let i = 0; i < songPaths.length; i += 1) {
    const songPath = songPaths[i];

    if (abortSignal?.aborted) {
      logger.warn('Removing songs in the music folder aborted by an abortController signal.', {
        reason: abortSignal?.reason
      });
      break;
    }

    const song = await getSongByPath(songPath);
    if (song == null) continue;

    const songData = convertToSongData(song);

    const data = await removeSong(songData);
    if (!data) {
      return {
        success: false,
        message: `Error occurred when trying to remove the song '${path.basename(song.path)}' from the library.`
      };
    }

    deletedSongIds.push(song.id);

    sendMessageToRenderer({
      messageCode: 'SONG_REMOVE_PROCESS_UPDATE',
      data: { total: songPaths.length, value: i }
    });
  }

  if (deletedSongIds.length > 0) {
    playbackService.onSongsRemoved(deletedSongIds);
  }

  dataUpdateEvent('songs/deletedSong');
  dataUpdateEvent('artists/deletedArtist');
  dataUpdateEvent('albums/deletedAlbum');
  dataUpdateEvent('genres/deletedGenre');
  dataUpdateEvent('playlists/deletedPlaylist');

  return {
    success: true,
    message: `${songPaths.length} songs removed and updated artists, albums, playlists and genres related to them.`
  };
};

export default removeSongsFromLibrary;
