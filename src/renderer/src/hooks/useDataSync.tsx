import { settingsQuery } from '@renderer/queries/settings';
import { useEffect } from 'react';

import { queryClient } from '..';
import { albumQuery } from '../queries/albums';
import { artistQuery } from '../queries/aritsts';
import { genreQuery } from '../queries/genres';
import { homeQuery } from '../queries/home';
import { playlistQuery } from '../queries/playlists';
import { searchQuery } from '../queries/search';
import { songQuery } from '../queries/songs';
import { getPlayer } from './useAudioPlayer';

/**
 * Hook for synchronizing data updates from the main process and audio playback events.
 *
 * Listens to IPC data update events from the main process and audio player playback transitions,
 * invalidating relevant React Query caches to keep the UI in sync.
 *
 * Handles the following data types:
 *
 * - Songs (new, updated, deleted, artworks, palette, likes)
 * - Artists (new, updated, deleted, artworks, likes)
 * - Albums (new, updated, deleted)
 * - Playlists (new, updated, deleted, songs added/removed)
 * - Genres (new, updated, deleted)
 * - Settings (preferences, theme, window state, etc.)
 * - History & Recently played songs (play events, skips, playback transitions)
 *
 * This hook automatically sets up listeners and cleanup.
 */
export function useDataSync(): void {
  useEffect(() => {
    const player = getPlayer();
    const handleSongChange = () => {
      queryClient.invalidateQueries({ queryKey: homeQuery.recentlyPlayedSongs.queryKey });
      queryClient.invalidateQueries({ queryKey: songQuery.history._def });
    };

    player.on('songLoaded', handleSongChange);
    return () => {
      player.off('songLoaded', handleSongChange);
    };
  }, []);

  useEffect(() => {
    const noticeDataUpdateEvents = (_: unknown, dataEvents: DataUpdateEvent[]) => {
      for (const dataEvent of dataEvents) {
        // Events that should invalidate the songs and home page queries.
        // The home page is co-invalidated with the song list because every
        // song-level change (artwork, palette, like, etc.) is also reflected
        // in home-page views.
        const songAndHomeEvents: DataUpdateEventTypes[] = [
          'songs',
          'songs/newSong',
          'songs/updatedSong',
          'songs/deletedSong',
          'songs/artworks',
          'songs/palette',
          'songs/likes',
          'songs/dislikes',
          'blacklist/songBlacklist',
          'blacklist/folderBlacklist'
        ];
        if (songAndHomeEvents.includes(dataEvent.dataType)) {
          queryClient.invalidateQueries({ queryKey: songQuery._def });
          queryClient.invalidateQueries({ queryKey: searchQuery.query._def });
          queryClient.invalidateQueries({ queryKey: homeQuery._def });
        }

        if (
          dataEvent.dataType === 'songs/unparsableSongs' ||
          dataEvent.dataType === 'songs/newSong'
        ) {
          queryClient.invalidateQueries({ queryKey: settingsQuery.unparsableSongs.queryKey });
        }

        // History / Recently played events
        const historyEvents: DataUpdateEventTypes[] = [
          'userData/recentlyPlayedSongs',
          'playlists/history',
          'songs/listeningData/listens',
          'songs/listeningData/skips'
        ];
        if (historyEvents.includes(dataEvent.dataType)) {
          queryClient.invalidateQueries({ queryKey: homeQuery.recentlyPlayedSongs.queryKey });
          queryClient.invalidateQueries({ queryKey: songQuery.history._def });
        }

        // Artist events
        const artistEvents: DataUpdateEventTypes[] = [
          'artists',
          'artists/likes',
          'artists/updatedArtist',
          'artists/deletedArtist',
          'artists/newArtist'
        ];
        if (dataEvent.dataType === 'artists/artworks') {
          queryClient.invalidateQueries({ queryKey: artistQuery.all._def });
          queryClient.invalidateQueries({ queryKey: artistQuery.single._def });
          queryClient.invalidateQueries({ queryKey: songQuery._def });
          queryClient.invalidateQueries({ queryKey: albumQuery._def });
          queryClient.invalidateQueries({ queryKey: searchQuery.query._def });
          queryClient.invalidateQueries({ queryKey: homeQuery._def });
        } else if (artistEvents.includes(dataEvent.dataType)) {
          queryClient.invalidateQueries({ queryKey: artistQuery._def });
          queryClient.invalidateQueries({ queryKey: searchQuery.query._def });
          queryClient.invalidateQueries({ queryKey: homeQuery._def });
        }

        // Album events
        const albumEvents: DataUpdateEventTypes[] = [
          'albums',
          'albums/updatedAlbum',
          'albums/deletedAlbum',
          'albums/newAlbum'
        ];
        if (albumEvents.includes(dataEvent.dataType)) {
          queryClient.invalidateQueries({ queryKey: albumQuery._def });
          queryClient.invalidateQueries({ queryKey: searchQuery.query._def });
        }

        // Playlist events
        const playlistEvents: DataUpdateEventTypes[] = [
          'playlists',
          'playlists/updatedPlaylist',
          'playlists/deletedPlaylist',
          'playlists/newPlaylist',
          'playlists/newSong',
          'playlists/deletedSong'
        ];
        if (playlistEvents.includes(dataEvent.dataType)) {
          queryClient.invalidateQueries({ queryKey: playlistQuery._def });
          queryClient.invalidateQueries({ queryKey: searchQuery.query._def });
          queryClient.invalidateQueries({ queryKey: homeQuery._def });
        }

        // Genre events
        const genreEvents: DataUpdateEventTypes[] = [
          'genres',
          'genres/newGenre',
          'genres/updatedGenre',
          'genres/deletedGenre'
        ];
        if (genreEvents.includes(dataEvent.dataType)) {
          queryClient.invalidateQueries({ queryKey: genreQuery._def });
          queryClient.invalidateQueries({ queryKey: searchQuery.query._def });
        }

        // Settings events
        const settingEvents: DataUpdateEventTypes[] = [
          'userData',
          'userData/theme',
          'userData/windowPosition',
          'userData/windowDiamension',
          'userData/recentSearches',
          'userData/sortingStates',
          'settings/preferences'
        ];
        if (settingEvents.includes(dataEvent.dataType)) {
          queryClient.invalidateQueries({ queryKey: settingsQuery._def });

          if (dataEvent.dataType === 'userData/recentSearches') {
            queryClient.invalidateQueries({ queryKey: searchQuery.recentResults.queryKey });
          }
        }
      }
    };

    window.api.dataUpdates.dataUpdateEvent(noticeDataUpdateEvents);

    return () => {
      window.api.dataUpdates.removeDataUpdateEventListeners();
    };
  }, []);
}
