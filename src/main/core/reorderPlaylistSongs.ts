import { getPlaylistById, reorderPlaylistSongsInDb } from '@main/db/queries/playlists';

import logger from '../logger';
import { dataUpdateEvent } from '../main';

const reorderPlaylistSongs = async (playlistId: number, orderedSongIds: number[]) => {
  logger.debug('Requested to reorder songs in playlist.', {
    playlistId,
    songCount: orderedSongIds.length
  });

  const playlist = await getPlaylistById(playlistId);

  if (!playlist) {
    logger.error('Failed to reorder songs in playlist because playlist not found.', { playlistId });
    throw new Error(`Playlist not found with the provided ID. ${playlistId}`);
  }

  await reorderPlaylistSongsInDb(playlist.id, orderedSongIds);

  dataUpdateEvent('playlists/updatedPlaylist');
  logger.info('Playlist songs reordered successfully.', {
    playlistId,
    songCount: orderedSongIds.length
  });
};

export default reorderPlaylistSongs;
