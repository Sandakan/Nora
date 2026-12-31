import { SpecialPlaylists } from '@common/playlists.enum';
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd';
import MainContainer from '@renderer/components/MainContainer';
import PlaylistInfoAndImgContainer from '@renderer/components/PlaylistsInfoPage/PlaylistInfoAndImgContainer';
import Song from '@renderer/components/SongsPage/Song';
import {
  playlistSongSortOptions,
  songFilterOptions
} from '@renderer/components/SongsPage/SongOptions';
import TitleContainer from '@renderer/components/TitleContainer';
import VirtualizedList from '@renderer/components/VirtualizedList';
import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import useSelectAllHandler from '@renderer/hooks/useSelectAllHandler';
import { useFilteringState, useSortingState, useUiPreferences } from '@renderer/hooks/useSettings';
import { queryClient } from '@renderer/index';
import { playlistQuery } from '@renderer/queries/playlists';
import { songQuery } from '@renderer/queries/songs';
import { store } from '@renderer/store/store';
import { isSongPlayableInQueue } from '@renderer/utils/isSongPlayableInQueue';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { lazy, useCallback, useContext, useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const routeApi = getRouteApi('/main-player/playlists/$playlistId');

const SensitiveActionConfirmPrompt = lazy(
  () => import('@renderer/components/SensitiveActionConfirmPrompt')
);

/**
 * Render the playlist detail page with playlist metadata, a virtualized list of songs, and controls
 * for playing, queuing, sorting, filtering, reordering, and playlist-specific actions.
 *
 * The component reads the current playlist ID and search params, persists the chosen sort order,
 * loads playlist and song data, and provides UI handlers for play, shuffle, add-to-queue, clear
 * history, reordering songs (drag-and-drop and context menu), and removing songs from the
 * playlist.
 *
 * @returns The JSX element for the playlist detail page.
 */
export default function PlaylistInfoPage() {
  const { playlistId } = routeApi.useParams({
    select: (params) => ({ playlistId: Number(params.playlistId) })
  });
  const { scrollTopOffset } = routeApi.useSearch();

  const queue = useSelector(store, (state) => state.queue);
  const [playlistSortingState, setPlaylistSortingState] = useSortingState(
    'playlistDetailPage',
    'customOrder',
    `playlist:${playlistId}`
  );
  const [playlistFilteringState, setPlaylistFilteringState] = useFilteringState(
    'playlistDetailPage',
    'notSelected',
    `playlist:${playlistId}`
  );
  const { preferences } = useUiPreferences();
  const { updateQueueData, changePromptMenuData, addNewNotifications, createQueue, playSong } =
    useContext(AppUpdateContext);
  const { t } = useTranslation();
  const { sortingOrder = playlistSortingState, filteringOrder = playlistFilteringState } =
    routeApi.useSearch();
  const navigate = useNavigate({ from: '/main-player/playlists/$playlistId' });

  useEffect(() => {
    if (sortingOrder !== playlistSortingState) {
      setPlaylistSortingState(sortingOrder);
    }
  }, [sortingOrder, playlistSortingState, setPlaylistSortingState]);

  useEffect(() => {
    if (filteringOrder !== playlistFilteringState) {
      setPlaylistFilteringState(filteringOrder);
    }
  }, [filteringOrder, playlistFilteringState, setPlaylistFilteringState]);

  const { data: playlistData } = useSuspenseQuery({
    ...playlistQuery.single({ playlistId: playlistId }),
    select: (data) => data.data[0]
  });
  const isCustomOrder = sortingOrder === 'customOrder';
  const isReorderingEnabled = isCustomOrder && filteringOrder === 'notSelected';

  const { data: playlistSongs = [] } = useQuery({
    ...songQuery.allSongInfo({
      songIds: playlistData.songs,
      sortType: sortingOrder,
      filterType: filteringOrder,
      preserveIdOrder: isCustomOrder
    }),
    enabled: Array.isArray(playlistData.songs)
  });

  const selectAllHandler = useSelectAllHandler(playlistSongs, 'songs', 'songId');

  const commitReorder = useCallback(
    async (newOrderedSongIds: number[]) => {
      const singleQueryKey = playlistQuery.single({ playlistId: playlistData.playlistId }).queryKey;
      const previousPlaylist =
        queryClient.getQueryData<PaginatedResult<Playlist, PlaylistSortTypes>>(singleQueryKey);

      const songById = new Map(playlistSongs.map((song) => [song.songId, song]));
      const reorderedSongs = newOrderedSongIds
        .map((id) => songById.get(id))
        .filter((song): song is SongData => song !== undefined);

      const nextSongsQueryKey = songQuery.allSongInfo({
        songIds: newOrderedSongIds,
        sortType: sortingOrder,
        filterType: filteringOrder,
        preserveIdOrder: isCustomOrder
      }).queryKey;

      queryClient.setQueryData<SongData[]>(nextSongsQueryKey, reorderedSongs);
      queryClient.setQueryData<PaginatedResult<Playlist, PlaylistSortTypes>>(
        singleQueryKey,
        (old) => {
          if (!old || old.data.length === 0) return old;
          return {
            ...old,
            data: [{ ...old.data[0], songs: newOrderedSongIds }, ...old.data.slice(1)]
          };
        }
      );

      try {
        await window.api.playlistsData.reorderPlaylistSongs(
          playlistData.playlistId,
          newOrderedSongIds
        );
      } catch (err) {
        if (previousPlaylist) {
          queryClient.setQueryData(singleQueryKey, previousPlaylist);
        }
        console.error(err);
      }
    },
    [filteringOrder, isCustomOrder, playlistData.playlistId, playlistSongs, sortingOrder]
  );

  const handleDragEnd = useCallback(
    (result: DropResult) => {
      if (!result.destination || result.destination.index === result.source.index) return;

      const updatedSongIds = playlistSongs.map((song) => song.songId);
      const [movedSongId] = updatedSongIds.splice(result.source.index, 1);
      updatedSongIds.splice(result.destination.index, 0, movedSongId);

      void commitReorder(updatedSongIds);
    },
    [commitReorder, playlistSongs]
  );

  const moveSongToIndex = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
      const updatedSongIds = playlistSongs.map((song) => song.songId);
      if (fromIndex >= updatedSongIds.length || toIndex >= updatedSongIds.length) return;

      const [movedSongId] = updatedSongIds.splice(fromIndex, 1);
      updatedSongIds.splice(toIndex, 0, movedSongId);

      void commitReorder(updatedSongIds);
    },
    [commitReorder, playlistSongs]
  );

  const getAdditionalContextMenuItems = useCallback(
    (item: SongData, index: number) => {
      const items: ContextMenuItem[] = [];

      if (isReorderingEnabled && index > 0) {
        items.push({
          label: t('playlistsPage.moveToTop'),
          iconName: 'vertical_align_top',
          handlerFunction: () => moveSongToIndex(index, 0)
        });
      }

      if (isReorderingEnabled && index < playlistSongs.length - 1) {
        items.push({
          label: t('playlistsPage.moveToBottom'),
          iconName: 'vertical_align_bottom',
          handlerFunction: () => moveSongToIndex(index, playlistSongs.length - 1)
        });
      }

      items.push({
        label: t('playlistsPage.removeFromThisPlaylist'),
        iconName: 'playlist_remove',
        handlerFunction: () =>
          window.api.playlistsData
            .removeSongFromPlaylist(playlistData.playlistId, item.songId)
            .then(
              (res) =>
                res.success &&
                addNewNotifications([
                  {
                    id: `${item.songId}Removed`,
                    duration: 5000,
                    content: t('playlistsPage.removeSongFromPlaylistSuccess', {
                      title: item.title,
                      playlistName: playlistData.name
                    })
                  }
                ])
            )
            .catch((err) => console.error(err))
      });

      return items;
    },
    [
      addNewNotifications,
      isReorderingEnabled,
      moveSongToIndex,
      playlistData.name,
      playlistData.playlistId,
      playlistSongs.length,
      t
    ]
  );

  const handleSongPlayBtnClick = useCallback(
    (currSongId: number) => {
      const queueSongIds = playlistSongs.filter(isSongPlayableInQueue).map((song) => song.songId);
      createQueue(queueSongIds, 'playlist', false, playlistData.playlistId, false);
      playSong(currSongId, true);
    },
    [createQueue, playSong, playlistData.playlistId, playlistSongs]
  );

  const clearSongHistory = useCallback(() => {
    changePromptMenuData(
      true,
      <SensitiveActionConfirmPrompt
        title={t('settingsPage.confirmSongHistoryDeletion')}
        content={t('settingsPage.songHistoryDeletionDisclaimer')}
        confirmButton={{
          label: t('settingsPage.clearHistory'),
          clickHandler: () =>
            window.api.audioLibraryControls
              .clearSongHistory()
              .then(
                (res) =>
                  res.success &&
                  addNewNotifications([
                    {
                      id: 'queueCleared',
                      duration: 5000,
                      content: t('settingsPage.songHistoryDeletionSuccess')
                    }
                  ])
              )
              .catch((err) => console.error(err))
        }}
      />
    );
  }, [addNewNotifications, changePromptMenuData, t]);

  const addSongsToQueue = useCallback(() => {
    const validSongIds = playlistSongs.filter(isSongPlayableInQueue).map((song) => song.songId);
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
  }, [addNewNotifications, playlistSongs, queue.songIds, t, updateQueueData]);

  const shuffleAndPlaySongs = useCallback(
    () =>
      createQueue(
        playlistSongs.filter(isSongPlayableInQueue).map((song) => song.songId),
        'playlist',
        true,
        playlistData.playlistId,
        true
      ),
    [createQueue, playlistData.playlistId, playlistSongs]
  );

  const playAllSongs = useCallback(
    () =>
      createQueue(
        playlistSongs.filter(isSongPlayableInQueue).map((song) => song.songId),
        'songs',
        false,
        playlistData.playlistId,
        true
      ),
    [createQueue, playlistData.playlistId, playlistSongs]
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
        title={playlistData.name}
        className="pr-4"
        buttons={[
          {
            label: t('settingsPage.clearHistory'),
            iconName: 'clear',
            clickHandler: clearSongHistory,
            isVisible: playlistData.playlistId === SpecialPlaylists.History,
            isDisabled: !(playlistData.songs && playlistData.songs.length > 0)
          },
          {
            label: t('common.playAll'),
            iconName: 'play_arrow',
            clickHandler: playAllSongs,
            isDisabled: !(playlistData.songs && playlistData.songs.length > 0)
          },
          {
            tooltipLabel: t('common.shuffleAndPlay'),
            iconName: 'shuffle',
            clickHandler: shuffleAndPlaySongs,
            isDisabled: !(playlistData.songs && playlistData.songs.length > 0)
          },
          {
            tooltipLabel: t('common.addToQueue'),
            iconName: 'add',
            clickHandler: addSongsToQueue,
            isDisabled: !(playlistData.songs && playlistData.songs.length > 0)
          }
        ]}
        dropdowns={[
          {
            name: 'songsPageFilterDropdown',
            type: `${t('common.filterBy')} :`,
            value: filteringOrder,
            options: songFilterOptions,
            onChange: (e) => {
              const order = e.currentTarget.value as SongFilterTypes;
              navigate({ search: (prev) => ({ ...prev, filteringOrder: order }) });
            }
          },
          {
            name: 'PlaylistPageSortDropdown',
            type: `${t('common.sortBy')} :`,
            value: sortingOrder,
            options: playlistSongSortOptions,
            onChange: (e) => {
              const order = e.currentTarget.value as SongSortTypes;
              navigate({ search: (prev) => ({ ...prev, sortingOrder: order }) });
            },
            isDisabled: !(playlistData.songs && playlistData.songs.length > 0)
          }
        ]}
      />
      {isReorderingEnabled && playlistSongs.length > 0 ? (
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable
            droppableId={`playlist-${playlistId}`}
            mode="virtual"
            renderClone={(provided, _, rubric) => {
              const data = playlistSongs[rubric.source.index];
              if (!data) return <div ref={provided.innerRef} />;
              return (
                <Song
                  provided={provided}
                  key={data.songId}
                  isDraggable
                  index={rubric.source.index}
                  ref={provided.innerRef}
                  isIndexingSongs={preferences.isSongIndexingEnabled}
                  {...data}
                  trackNo={undefined}
                />
              );
            }}
          >
            {(droppableProvided) => (
              <VirtualizedList
                data={playlistSongs}
                fixedItemHeight={60}
                scrollerRef={droppableProvided.innerRef}
                scrollTopOffset={scrollTopOffset}
                components={{
                  Header: () => (
                    <PlaylistInfoAndImgContainer playlist={playlistData} songs={playlistSongs} />
                  ),
                  Item: ({ children, ...props }: { children?: ReactNode }) => (
                    <div {...props} className="height-preserving-container">
                      {children}
                    </div>
                  )
                }}
                itemContent={(index, item) => (
                  <Draggable draggableId={String(item.songId)} index={index} key={item.songId}>
                    {(provided) => (
                      <Song
                        provided={provided}
                        key={`${item.songId}-${index}`}
                        isDraggable
                        index={index}
                        ref={provided.innerRef}
                        isIndexingSongs={preferences.isSongIndexingEnabled}
                        onPlayClick={handleSongPlayBtnClick}
                        selectAllHandler={selectAllHandler}
                        {...item}
                        trackNo={undefined}
                        additionalContextMenuItems={getAdditionalContextMenuItems(item, index)}
                      />
                    )}
                  </Draggable>
                )}
              />
            )}
          </Droppable>
        </DragDropContext>
      ) : (
        <VirtualizedList
          data={playlistSongs}
          fixedItemHeight={60}
          scrollTopOffset={scrollTopOffset}
          components={{
            Header: () => (
              <PlaylistInfoAndImgContainer playlist={playlistData} songs={playlistSongs} />
            )
          }}
          itemContent={(index, item) => (
            <Song
              key={item.songId}
              index={index}
              isIndexingSongs={preferences.isSongIndexingEnabled}
              onPlayClick={handleSongPlayBtnClick}
              selectAllHandler={selectAllHandler}
              {...item}
              trackNo={undefined}
              additionalContextMenuItems={getAdditionalContextMenuItems(item, index)}
            />
          )}
        />
      )}
      {playlistSongs.length === 0 && (
        <div className="no-songs-container appear-from-bottom text-font-color-black dark:text-font-color-white relative flex h-full grow flex-col items-center justify-center text-center text-lg font-light opacity-80!">
          <span className="material-icons-round-outlined mb-4 text-5xl">brightness_empty</span>
          {t('playlist.empty')}
        </div>
      )}
    </MainContainer>
  );
}
