import { SpecialPlaylists } from '@common/playlists.enum';
import roundTo from '@common/roundTo';
import Button from '@renderer/components/Button';
import MostLovedArtists from '@renderer/components/HomePage/MostLovedArtists';
import MostLovedSongs from '@renderer/components/HomePage/MostLovedSongs';
import RecentlyAddedSongs from '@renderer/components/HomePage/RecentlyAddedSongs';
import RecentlyPlayedArtists from '@renderer/components/HomePage/RecentlyPlayedArtists';
import RecentlyPlayedSongs from '@renderer/components/HomePage/RecentlyPlayedSongs';
import RecommendedSongs from '@renderer/components/HomePage/RecommendedSongs';
import SpecialPlaylistCard from '@renderer/components/HomePage/SpecialPlaylistCard';
import MainContainer from '@renderer/components/MainContainer';
import SecondaryContainer from '@renderer/components/SecondaryContainer';
import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import useResizeObserver from '@renderer/hooks/useResizeObserver';
import { artistQuery } from '@renderer/queries/aritsts';
import { homeQuery } from '@renderer/queries/home';
import { recommendationQuery } from '@renderer/queries/recommendations';
import { songQuery } from '@renderer/queries/songs';
import storage from '@renderer/utils/localStorage';
import { useSuspenseQuery } from '@tanstack/react-query';
import { lazy, useCallback, useContext, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import favoritesPlaylistCoverImage from '../../assets/images/webp/favorites-playlist-icon.webp';
import historyPlaylistCoverImage from '../../assets/images/webp/history-playlist-icon.webp';

const ErrorPrompt = lazy(() => import('@renderer/components/ErrorPrompt'));
const AddMusicFoldersPrompt = lazy(
  () => import('@renderer/components/MusicFoldersPage/AddMusicFoldersPrompt')
);

export function HomePage() {
  const { updateContextMenuData, changePromptMenuData, addNewNotifications } =
    useContext(AppUpdateContext);
  const { t } = useTranslation();

  const {
    data: { data: latestSongs }
  } = useSuspenseQuery(songQuery.all({ sortType: 'dateAddedDescending', start: 0, end: 30 }));
  const { data: recentlyPlayedSongs } = useSuspenseQuery(homeQuery.recentlyPlayedSongs);
  const { data: recommendedSongs } = useSuspenseQuery(
    recommendationQuery.personalized({ limit: 15 })
  );
  const { data: recentSongArtists } = useSuspenseQuery(homeQuery.recentSongArtists);
  const { data: mostLovedSongs } = useSuspenseQuery(homeQuery.mostLovedSongs);
  const {
    data: { data: mostLovedArtists }
  } = useSuspenseQuery(artistQuery.all({ sortType: 'aToZ', start: 0, end: 30 }));

  const SONG_CARD_MIN_WIDTH = 280;
  const ARTIST_WIDTH = 175;

  const recentlyAddedSongsContainerRef = useRef<HTMLDivElement>(null);
  const recentlyAddedSongsContainerDiamensions = useResizeObserver(recentlyAddedSongsContainerRef);
  const { noOfRecentlyAddedSongCards, noOfRecentandLovedArtists, noOfRecentandLovedSongCards } =
    useMemo(() => {
      const { width } = recentlyAddedSongsContainerDiamensions;

      return {
        noOfRecentlyAddedSongCards: Math.floor(width / SONG_CARD_MIN_WIDTH) * 2 || 5,
        noOfRecentandLovedSongCards: Math.floor(width / SONG_CARD_MIN_WIDTH) || 3,
        noOfRecentandLovedArtists: Math.floor(width / ARTIST_WIDTH) || 5
      };
    }, [recentlyAddedSongsContainerDiamensions]);

  const addNewSongs = useCallback(() => {
    changePromptMenuData(true, <AddMusicFoldersPrompt />);
  }, [changePromptMenuData]);

  const importAppData = useCallback(
    (
      _: unknown,
      setIsDisabled: (state: boolean) => void,
      setIsPending: (state: boolean) => void
    ) => {
      setIsDisabled(true);
      setIsPending(true);

      return window.api.settingsHelpers
        .importAppData()
        .then((res) => {
          if (res) storage.setAllItems(res);
          return undefined;
        })
        .finally(() => {
          setIsDisabled(false);
          setIsPending(false);
        })
        .catch((err) => console.error(err));
    },
    []
  );

  const homePageContextMenus: ContextMenuItem[] = useMemo(
    () =>
      window.api.properties.isInDevelopment
        ? [
            {
              label: 'Alert Error',
              iconName: 'report',
              handlerFunction: () =>
                changePromptMenuData(
                  true,
                  <ErrorPrompt
                    reason="JUST_FOR_FUN"
                    message={
                      <>
                        This prompt is used to develop the prompt menu. Instead of clicking doing
                        something that will open a prompt and also result in consequences, this
                        approach is much better because nothing will change when opening this
                        prompt.
                      </>
                    }
                    showSendFeedbackBtn
                  />,
                  'error-alert-prompt'
                )
            },
            {
              label: 'Show Notification',
              iconName: 'notifications_active',
              handlerFunction: () => {
                const duration = Math.random() * 10000;
                const value = roundTo(Math.random(), 2);
                addNewNotifications([
                  {
                    id: duration.toString(),
                    duration: 5 * 60 * 1000,
                    content: `This is a notification with a number ${value}`,
                    iconName: 'notifications_active',
                    type: 'WITH_PROGRESS_BAR',
                    progressBarData: { total: 1, value: value }
                  }
                ]);
              }
            }
          ]
        : [],
    [changePromptMenuData, addNewNotifications]
  );

  return (
    <MainContainer
      className="home-page relative h-full! [scrollbar-gutter:stable] overflow-y-auto pl-0!"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (homePageContextMenus.length > 0)
          updateContextMenuData(true, homePageContextMenus, e.pageX, e.pageY);
      }}
      ref={recentlyAddedSongsContainerRef}
    >
      <>
        <SecondaryContainer className="appear-from-bottom mt-4 h-fit max-h-full w-full pb-4 pl-8">
          <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight mt-1 mb-4 flex items-center justify-between text-2xl font-medium">
            {t('homePage.favoritesAndRecaps')}
          </div>
          <div className="flex gap-4">
            <SpecialPlaylistCard
              playlistId={SpecialPlaylists.Favorites}
              label="Favorites"
              to="/main-player/playlists/favorites"
              artworkPath={favoritesPlaylistCoverImage}
            />
            <SpecialPlaylistCard
              playlistId={SpecialPlaylists.History}
              label="History"
              to="/main-player/playlists/history"
              artworkPath={historyPlaylistCoverImage}
            />
          </div>
        </SecondaryContainer>
        {recentlyAddedSongsContainerRef.current && (
          <>
            {latestSongs[0] !== null && (
              <RecentlyAddedSongs
                latestSongs={latestSongs}
                noOfVisibleSongs={noOfRecentlyAddedSongCards}
              />
            )}
            <RecentlyPlayedSongs
              recentlyPlayedSongs={recentlyPlayedSongs.slice(0, noOfRecentandLovedSongCards)}
              noOfVisibleSongs={noOfRecentandLovedSongCards}
            />
            {recommendedSongs.length > 0 && (
              <RecommendedSongs
                recommendedSongs={recommendedSongs}
                noOfVisibleSongs={noOfRecentandLovedSongCards}
              />
            )}
            <RecentlyPlayedArtists
              recentlyPlayedSongArtists={recentSongArtists}
              noOfVisibleArtists={noOfRecentandLovedArtists}
            />
            <MostLovedSongs
              mostLovedSongs={mostLovedSongs.slice(0, noOfRecentandLovedSongCards)}
              noOfVisibleSongs={noOfRecentandLovedSongCards}
            />
            <MostLovedArtists
              mostLovedArtists={mostLovedArtists}
              noOfVisibleArtists={noOfRecentandLovedArtists}
            />
          </>
        )}

        {latestSongs.length === 0 && (
          <div className="no-songs-container appear-from-bottom text-font-color-black dark:text-font-color-white flex h-full w-full flex-col items-center justify-center text-center text-xl">
            <span className="material-icons-round-outlined text-font-color-highlight dark:text-dark-font-color-highlight mb-4 text-6xl">
              brightness_empty
            </span>{' '}
            <div className="text-font-color-highlight dark:text-dark-font-color-highlight mb-2 text-2xl font-medium">
              {t('homePage.empty')}
            </div>
            <p className="text-sm">{t('homePage.emptyDescription')}</p>
            <div className="mt-4 flex items-center justify-between gap-4">
              <Button
                className="mr-0!"
                label={t('foldersPage.addFolder')}
                iconName="create_new_folder"
                iconClassName="material-icons-round-outlined"
                clickHandler={addNewSongs}
              />
              <Button
                className="mr-0!"
                label={t('settingsPage.importAppData')}
                iconName="publish"
                clickHandler={importAppData}
              />
            </div>
          </div>
        )}
        {latestSongs.length > 0 && latestSongs[0] !== null && recentlyPlayedSongs.length === 0 && (
          <div className="no-songs-container flex h-full w-full flex-col items-center justify-center text-center text-lg font-normal text-black/60 dark:text-white/60">
            <span className="material-icons-round-outlined mb-1 text-4xl">headphones</span>{' '}
            <p className="text-sm">{t('homePage.listenMoreToShowMetrics')}</p>
          </div>
        )}
      </>
    </MainContainer>
  );
}
