import { useQueueOperations } from '@renderer/hooks/useQueueOperations';
import { useUiPreferences } from '@renderer/hooks/useSettings';
import { recommendationQuery } from '@renderer/queries/recommendations';
import { songQuery } from '@renderer/queries/songs';
import { store } from '@renderer/store/store';
import { isSongPlayableInQueue } from '@renderer/utils/isSongPlayableInQueue';
import { useQuery } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-store';
import { useCallback, useContext, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { AppUpdateContext } from '../../contexts/AppUpdateContext';
import OnlineTagsAndStats from '../ListenBrainz/OnlineTagsAndStats';
import Song from '../SongsPage/Song';
import TitleContainer from '../TitleContainer';
import UnAvailableTrack from './UnAvailableTrack';

type Props = { songId: number };

const SimilarTracksContainer = (props: Props) => {
  const bodyBackgroundImage = useSelector(store, (state) => state.bodyBackgroundImage);
  const { preferences } = useUiPreferences();

  const { addToNext } = useQueueOperations();
  const { createQueue, playSong, addNewNotifications } = useContext(AppUpdateContext);
  const { t } = useTranslation();

  const { songId } = props;

  const { data: localSimilarSongs = [] } = useQuery(
    recommendationQuery.similarSongs({ songId, limit: 10 })
  );

  const { data: onlineSimilarTracks } = useQuery({
    ...songQuery.fetchSimilarTracks({ songId }),
    staleTime: 30 * 60 * 1000
  });

  const similarSongs = useMemo(() => {
    const merged: Array<{ song: SongData }> = [...localSimilarSongs];
    const seenIds = new Set(localSimilarSongs.map((item) => item.song.songId));
    for (const track of onlineSimilarTracks?.availableTracks ?? []) {
      if (track.songData && !seenIds.has(track.songData.songId)) {
        merged.push({ song: track.songData });
        seenIds.add(track.songData.songId);
      }
    }
    return merged;
  }, [localSimilarSongs, onlineSimilarTracks?.availableTracks]);

  const handleSongPlayBtnClick = useCallback(
    (startSongId?: number) => {
      const queueSongIds = similarSongs
        .map((item) => item.song)
        .filter(isSongPlayableInQueue)
        .map((song) => song.songId);

      createQueue(queueSongIds, 'songs', false, undefined, !startSongId);
      if (startSongId) playSong(startSongId, true);
    },
    [similarSongs, createQueue, playSong]
  );

  const addSongsToPlayNext = useCallback(() => {
    const queueSongIds = similarSongs
      .map((item) => item.song)
      .filter((song) => !song.isBlacklisted)
      .map((song) => song.songId);

    addToNext(queueSongIds, { removeDuplicates: false });
    addNewNotifications([
      {
        id: `${queueSongIds.length}PlayNext`,
        duration: 5000,
        content: t('notifications.playingNextSongsWithCount', {
          count: queueSongIds.length
        }),
        iconName: 'shortcut'
      }
    ]);
  }, [similarSongs, addToNext, addNewNotifications, t]);

  const similarTrackComponents = useMemo(
    () =>
      similarSongs.map(({ song }, index) => (
        <Song
          key={song.songId}
          index={index}
          isIndexingSongs={preferences?.isSongIndexingEnabled}
          title={song.title}
          artists={song.artists}
          album={song.album}
          artworkPaths={song.artworkPaths}
          duration={song.duration}
          songId={song.songId}
          path={song.path}
          reaction={song.reaction}
          year={song.year}
          isBlacklisted={song.isBlacklisted}
          onPlayClick={handleSongPlayBtnClick}
        />
      )),
    [handleSongPlayBtnClick, preferences?.isSongIndexingEnabled, similarSongs]
  );

  const hasUnavailableTracks = (onlineSimilarTracks?.unAvailableTracks?.length ?? 0) > 0;
  const hasOnlineMeta = Boolean(onlineSimilarTracks?.tags || onlineSimilarTracks?.stats);

  if (similarTrackComponents.length === 0 && !hasUnavailableTracks && !hasOnlineMeta) return null;

  return (
    <div className="w-full">
      {hasOnlineMeta && (
        <OnlineTagsAndStats
          tags={onlineSimilarTracks?.tags}
          stats={onlineSimilarTracks?.stats}
          className="mr-4"
        />
      )}

      {similarTrackComponents.length > 0 && (
        <>
          <TitleContainer
            title={t('songInfoPage.similarTracksInLibrary')}
            buttons={[
              {
                label: t('common.play'),
                clickHandler: () => handleSongPlayBtnClick(),
                iconName: 'play_arrow',
                className: 'bg-background-color-1/40! dark:bg-dark-background-color-1/40!'
              },
              {
                label: t('common.playNextAll'),
                clickHandler: addSongsToPlayNext,
                iconName: 'shortcut',
                className: 'bg-background-color-1/40! dark:bg-dark-background-color-1/40!'
              }
            ]}
            titleClassName="text-xl! text-font-color-black font-normal! dark:text-font-color-white"
            className={`title-container ${
              bodyBackgroundImage
                ? 'text-font-color-white'
                : 'text-font-color-black dark:text-font-color-white'
            } !mt-8 mb-4`}
          />
          <div className="my-2 flex flex-wrap">{similarTrackComponents}</div>
        </>
      )}

      {hasUnavailableTracks && (
        <div className="mt-6">
          <TitleContainer
            title={t('songInfoPage.otherSimilarTracks', 'More Similar Tracks on ListenBrainz')}
            titleClassName="text-lg! text-font-color-black font-normal! dark:text-font-color-white"
            className={`title-container ${
              bodyBackgroundImage
                ? 'text-font-color-white'
                : 'text-font-color-black dark:text-font-color-white'
            } mb-3`}
          />
          <div className="my-2 flex flex-wrap gap-2">
            {onlineSimilarTracks!.unAvailableTracks.map((track) => (
              <UnAvailableTrack
                key={track.mbid ?? track.title}
                title={track.title}
                artists={track.artists}
                url={track.url}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default SimilarTracksContainer;
