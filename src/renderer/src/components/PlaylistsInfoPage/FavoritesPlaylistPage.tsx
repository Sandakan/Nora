import { SpecialPlaylists } from '@common/playlists.enum';
import MainContainer from '@renderer/components/MainContainer';
import PlaylistInfoAndImgContainer from '@renderer/components/PlaylistsInfoPage/PlaylistInfoAndImgContainer';
import Song from '@renderer/components/SongsPage/Song';
import { songSortOptions } from '@renderer/components/SongsPage/SongOptions';
import TitleContainer from '@renderer/components/TitleContainer';
import VirtualizedList from '@renderer/components/VirtualizedList';
import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import useSelectAllHandler from '@renderer/hooks/useSelectAllHandler';
import { useSortingState, useUiPreferences } from '@renderer/hooks/useSettings';
import { queryClient } from '@renderer/index';
import { songQuery } from '@renderer/queries/songs';
import { store } from '@renderer/store/store';
import { isSongPlayableInQueue } from '@renderer/utils/isSongPlayableInQueue';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { useCallback, useContext, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import favoritesPlaylistCoverImage from '../../assets/images/webp/favorites-playlist-icon.webp';

const routeApi = getRouteApi('/main-player/playlists/favorites');

const playlistData: Playlist = {
  playlistId: SpecialPlaylists.Favorites, // Special ID for Favorites playlist
  name: 'Favorites',
  artworkPaths: {
    artworkPath: favoritesPlaylistCoverImage,
    optimizedArtworkPath: favoritesPlaylistCoverImage,
    isDefaultArtwork: true
  },
  songs: [],
  createdDate: new Date(),
  isArtworkAvailable: true
};

/**
 * Renders the Favorites playlist information and song list UI with controls for playback, queue
 * management, import, and sorting.
 *
 * The component loads the current Favorites songs (respecting the selected sort order), persists
 * the sort order to local storage, and provides actions to play a single song, play all, shuffle
 * and play, add songs to the queue, and import favorites. It also supports Ctrl+A to select all
 * songs and disables controls when there are no favorite songs.
 *
 * @returns The React element representing the Favorites playlist info page.
 */
export default function FavoritesPlaylistInfoPage() {
  const { scrollTopOffset } = routeApi.useSearch();

  const queue = useSelector(store, (state) => state.queue);
  const [playlistSortingState, setPlaylistSortingState] = useSortingState(
    'playlistDetailPage',
    'addedOrder',
    'favorites'
  );
  const { preferences } = useUiPreferences();
  const { updateQueueData, addNewNotifications, createQueue, playSong } =
    useContext(AppUpdateContext);
  const { t } = useTranslation();
  const { sortingOrder = playlistSortingState } = routeApi.useSearch();
  const navigate = useNavigate({ from: '/main-player/playlists/favorites' });

  useEffect(() => {
    if (sortingOrder !== playlistSortingState) {
      setPlaylistSortingState(sortingOrder);
    }
  }, [sortingOrder, playlistSortingState, setPlaylistSortingState]);

  const { data: favoriteSongs = [] } = useSuspenseQuery({
    ...songQuery.favorites({ sortType: sortingOrder }),
    select: (data) => data.data
  });

  const selectAllHandler = useSelectAllHandler(favoriteSongs, 'songs', 'songId');

  const handleSongPlayBtnClick = useCallback(
    (currSongId: number) => {
      const queueSongIds = favoriteSongs.filter(isSongPlayableInQueue).map((song) => song.songId);
      createQueue(queueSongIds, 'favorites', false, '', false);
      playSong(currSongId, true);
    },
    [createQueue, playSong, favoriteSongs]
  );

  const addSongsToQueue = useCallback(() => {
    const validSongIds = favoriteSongs.filter(isSongPlayableInQueue).map((song) => song.songId);
    updateQueueData(undefined, [...queue.songIds, ...validSongIds]);
    addNewNotifications([
      {
        id: `addedToQueue`,
        duration: 5000,
        content: t('notifications.addedToQueue', {
          count: validSongIds.length
        })
      }
    ]);
  }, [addNewNotifications, favoriteSongs, queue.songIds, t, updateQueueData]);

  const shuffleAndPlaySongs = useCallback(
    () =>
      createQueue(
        favoriteSongs.filter(isSongPlayableInQueue).map((song) => song.songId),
        'favorites',
        true,
        '',
        true
      ),
    [createQueue, favoriteSongs]
  );

  const playAllSongs = useCallback(
    () =>
      createQueue(
        favoriteSongs.filter(isSongPlayableInQueue).map((song) => song.songId),
        'favorites',
        false,
        '',
        true
      ),
    [createQueue, favoriteSongs]
  );

  const importSongsToFavorites = useCallback(() => {
    window.api.playlistsData
      .importPlaylist(SpecialPlaylists.Favorites)
      .then(() => {
        queryClient.invalidateQueries({
          queryKey: songQuery.favorites({ sortType: sortingOrder }).queryKey
        });
      })
      .catch((err) => console.error(err));
  }, [sortingOrder]);

  return (
    <MainContainer
      className="main-container playlist-info-page-container h-full! px-8 pr-0! pb-0!"
      focusable
      onKeyDown={(e) => {
        if (e.ctrlKey && e.key === 'a') {
          e.stopPropagation();
          selectAllHandler();
        }
      }}
    >
      <TitleContainer
        title={t('playlistsPage.favorites')}
        className="pr-4"
        buttons={[
          {
            label: t('playlist.importSongs'),
            iconName: 'download',
            clickHandler: importSongsToFavorites
          },
          {
            label: t('common.playAll'),
            iconName: 'play_arrow',
            clickHandler: playAllSongs,
            isDisabled: !(favoriteSongs.length > 0)
          },
          {
            tooltipLabel: t('common.shuffleAndPlay'),
            iconName: 'shuffle',
            clickHandler: shuffleAndPlaySongs,
            isDisabled: !(favoriteSongs.length > 0)
          },
          {
            tooltipLabel: t('common.addToQueue'),
            iconName: 'add',
            clickHandler: addSongsToQueue,
            isDisabled: !(favoriteSongs.length > 0)
          }
        ]}
        dropdowns={[
          {
            name: 'PlaylistPageSortDropdown',
            type: `${t('common.sortBy')} :`,
            value: sortingOrder,
            options: songSortOptions,
            onChange: (e) => {
              const order = e.currentTarget.value as SongSortTypes;
              navigate({ search: (prev) => ({ ...prev, sortingOrder: order }), replace: true });
            },
            isDisabled: !(favoriteSongs.length > 0)
          }
        ]}
      />
      <VirtualizedList
        data={favoriteSongs}
        fixedItemHeight={60}
        scrollTopOffset={scrollTopOffset}
        components={{
          Header: () => (
            <PlaylistInfoAndImgContainer playlist={playlistData} songs={favoriteSongs} />
          )
        }}
        itemContent={(index, item) => {
          return (
            <Song
              key={index}
              // # Since the first element is the PlaylistInfoAndImgContainer, we need to subtract 1
              index={index - 1}
              isIndexingSongs={preferences.isSongIndexingEnabled}
              onPlayClick={handleSongPlayBtnClick}
              selectAllHandler={selectAllHandler}
              {...item}
              trackNo={undefined}
            />
          );
        }}
      />
      {favoriteSongs.length === 0 && (
        <div className="no-songs-container appear-from-bottom text-font-color-black dark:text-font-color-white relative flex h-full grow flex-col items-center justify-center text-center text-lg font-light opacity-80!">
          <span className="material-icons-round-outlined mb-4 text-5xl">brightness_empty</span>
          {t('playlist.empty')}
        </div>
      )}
    </MainContainer>
  );
}
