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
import { songQuery } from '@renderer/queries/songs';
import { store } from '@renderer/store/store';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { useCallback, useContext, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import historyPlaylistCoverImage from '../../assets/images/webp/history-playlist-icon.webp';

const routeApi = getRouteApi('/main-player/playlists/history');

const playlistData: Playlist = {
  playlistId: SpecialPlaylists.History, // Special ID for History playlist
  name: 'History',
  artworkPaths: {
    artworkPath: historyPlaylistCoverImage,
    optimizedArtworkPath: historyPlaylistCoverImage,
    isDefaultArtwork: true
  },
  songs: [],
  createdDate: new Date(),
  isArtworkAvailable: true
};

/**
 * Render the History playlist details page with controls for playback, queue management, selection,
 * and sorting.
 *
 * The page displays saved history songs, provides actions to play, shuffle, and add songs to the
 * queue, supports select-all, and persists the playlist sorting preference to local storage when it
 * changes.
 *
 * @returns A React element representing the History playlist information page.
 */
export default function HistoryPlaylistInfoPage() {
  const { scrollTopOffset } = routeApi.useSearch();

  const queue = useSelector(store, (state) => state.queue);
  const [playlistSortingState, setPlaylistSortingState] = useSortingState(
    'playlistDetailPage',
    'addedOrder',
    'history'
  );
  const { preferences } = useUiPreferences();
  const { updateQueueData, addNewNotifications, createQueue, playSong } =
    useContext(AppUpdateContext);
  const { t } = useTranslation();
  const { sortingOrder = playlistSortingState } = routeApi.useSearch();
  const navigate = useNavigate({ from: '/main-player/playlists/history' });

  useEffect(() => {
    if (sortingOrder !== playlistSortingState) {
      setPlaylistSortingState(sortingOrder);
    }
  }, [sortingOrder, playlistSortingState, setPlaylistSortingState]);

  const { data: historySongs = [] } = useSuspenseQuery({
    ...songQuery.history({ sortType: sortingOrder }),
    select: (data) => data.data
  });

  const selectAllHandler = useSelectAllHandler(historySongs, 'songs', 'songId');

  const handleSongPlayBtnClick = useCallback(
    (currSongId: number) => {
      const queueSongIds = historySongs
        .filter((song) => !song.isBlacklisted)
        .map((song) => song.songId);
      createQueue(queueSongIds, 'playlist', false, 'history', false);
      playSong(currSongId, true);
    },
    [createQueue, playSong, historySongs]
  );

  const addSongsToQueue = useCallback(() => {
    const validSongIds = historySongs
      .filter((song) => !song.isBlacklisted)
      .map((song) => song.songId);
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
  }, [addNewNotifications, historySongs, queue.songIds, t, updateQueueData]);

  const shuffleAndPlaySongs = useCallback(
    () =>
      createQueue(
        historySongs.filter((song) => !song.isBlacklisted).map((song) => song.songId),
        'playlist',
        true,
        'history',
        true
      ),
    [createQueue, historySongs]
  );

  const playAllSongs = useCallback(
    () =>
      createQueue(
        historySongs.filter((song) => !song.isBlacklisted).map((song) => song.songId),
        'songs',
        false,
        'history',
        true
      ),
    [createQueue, historySongs]
  );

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
        title={t('playlistsPage.history')}
        className="pr-4"
        buttons={[
          {
            label: t('common.playAll'),
            iconName: 'play_arrow',
            clickHandler: playAllSongs,
            isDisabled: !(historySongs.length > 0)
          },
          {
            tooltipLabel: t('common.shuffleAndPlay'),
            iconName: 'shuffle',
            clickHandler: shuffleAndPlaySongs,
            isDisabled: !(historySongs.length > 0)
          },
          {
            tooltipLabel: t('common.addToQueue'),
            iconName: 'add',
            clickHandler: addSongsToQueue,
            isDisabled: !(historySongs.length > 0)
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
            isDisabled: !(historySongs.length > 0)
          }
        ]}
      />
      <VirtualizedList
        data={historySongs}
        fixedItemHeight={60}
        scrollTopOffset={scrollTopOffset}
        components={{
          Header: () => <PlaylistInfoAndImgContainer playlist={playlistData} songs={historySongs} />
        }}
        itemContent={(index, item) => {
          return (
            <Song
              key={index}
              index={index}
              isIndexingSongs={preferences.isSongIndexingEnabled}
              onPlayClick={handleSongPlayBtnClick}
              selectAllHandler={selectAllHandler}
              {...item}
              trackNo={undefined}
            />
          );
        }}
      />
      {historySongs.length === 0 && (
        <div className="no-songs-container appear-from-bottom text-font-color-black dark:text-font-color-white relative flex h-full grow flex-col items-center justify-center text-center text-lg font-light opacity-80!">
          <span className="material-icons-round-outlined mb-4 text-5xl">brightness_empty</span>
          {t('playlist.empty')}
        </div>
      )}
    </MainContainer>
  );
}
