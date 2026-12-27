import { isLyricsEnhancedSynced } from '@common/isLyricsSynced';
import Button from '@renderer/components/Button';
import LyricLine from '@renderer/components/LyricsPage/LyricLine';
import LyricsMetadata from '@renderer/components/LyricsPage/LyricsMetadata';
import NoLyrics from '@renderer/components/LyricsPage/NoLyrics';
import MainContainer from '@renderer/components/MainContainer';
import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import useActiveLyricLine from '@renderer/hooks/useActiveLyricLine';
import useNetworkConnectivity from '@renderer/hooks/useNetworkConnectivity';
import { useUiPreferences } from '@renderer/hooks/useSettings';
import useSkipLyricsLines from '@renderer/hooks/useSkipLyricsLines';
import { queryClient } from '@renderer/index';
import { lyricsQuery } from '@renderer/queries/lyrics';
import { updateRouteState } from '@renderer/store/routeStateStore';
import { store } from '@renderer/store/store';
import { useMutation, useQuery } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { appPreferences } from '../../../../../package.json';

const { metadataEditingSupportedExtensions } = appPreferences;

const routeApi = getRouteApi('/main-player/lyrics/');

export default function LyricsPage() {
  const { preferences } = useUiPreferences();
  const currentSongData = useSelector(store, (state) => state.currentSongData);

  const { t } = useTranslation();
  const { addNewNotifications } = useContext(AppUpdateContext);
  const { isAutoScrolling } = routeApi.useSearch();
  const navigate = useNavigate({ from: '/main-player/lyrics/' });
  const { isOnline } = useNetworkConnectivity();

  const [lyricsType, setLyricsType] = useState<LyricsTypes>('ANY');
  const [lyricsRequestType, setLyricsRequestType] = useState<LyricsRequestTypes>('ANY');

  const { data: lyrics, isPending: isLoadingLyrics } = useQuery({
    ...lyricsQuery.single({
      title: currentSongData.title,
      artists: Array.isArray(currentSongData.artists)
        ? currentSongData.artists.map((artist) => artist.name)
        : [],
      album: currentSongData.album?.name,
      path: currentSongData.path,
      duration: currentSongData.duration,
      lyricsType: lyricsType,
      lyricsRequestType: lyricsRequestType,
      saveLyricsAutomatically: preferences.lyricsAutomaticallySaveState
    }),
    // Put stale time to infinity to prevent refetching after stale time has passed
    staleTime: Infinity
  });

  const { mutate: saveLyricsToSong } = useMutation({
    mutationFn: (data: { songPath: string; songLyrics: SongLyrics }) =>
      window.api.lyrics.saveLyricsToSong(data.songPath, data.songLyrics),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: lyricsQuery.single._def });
    }
  });

  const { mutate: saveLyricsToLrcFile } = useMutation({
    mutationFn: (data: { songPath: string; songLyrics: SongLyrics }) =>
      window.api.lyrics.saveLyricsToLrcFile(data.songPath, data.songLyrics),
    onSuccess: (result) => {
      if (result.saved) {
        addNewNotifications([
          {
            id: 'lrcSaveSuccessful',
            duration: 5000,
            content: t('lyricsEditorSavePrompt.lrcSaveSuccess'),
            iconName: 'check'
          }
        ]);
      }
    }
  });

  const { mutate: resetLyrics } = useMutation({
    mutationFn: () => window.api.lyrics.resetLyrics(),
    onMutate: () => {
      setLyricsRequestType('ANY');
      setLyricsType('ANY');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: lyricsQuery.single._def });
    }
  });

  const lyricsLinesContainerRef = useRef<HTMLDivElement>(null);
  useSkipLyricsLines(lyrics);
  const activeLineIndex = useActiveLyricLine(lyrics?.lyrics?.parsedLyrics, lyrics?.lyrics?.offset);

  const copyright = useMemo(() => lyrics?.lyrics?.copyright, [lyrics]);

  const lyricsComponents = useMemo(() => {
    if (lyrics && lyrics?.lyrics) {
      const { isSynced, parsedLyrics, offset = 0 } = lyrics.lyrics;

      if (isSynced && parsedLyrics) {
        const syncedLyricsLines = parsedLyrics.map((lyric, index) => {
          const { originalText } = lyric;
          const start = (lyric?.start || 0) + offset;
          const end =
            (lyric.end === Number.POSITIVE_INFINITY ? currentSongData.duration : lyric.end || 0) +
            offset;

          return (
            <LyricLine
              playerType="normal"
              key={index}
              index={index}
              isActive={activeLineIndex === index}
              lyric={originalText}
              translatedLyricLines={lyric.translatedTexts}
              syncedLyrics={{ start, end }}
              isAutoScrolling={isAutoScrolling}
              convertedLyric={lyric.romanizedText}
            />
          );
        });

        const firstLine = (
          <LyricLine
            playerType="normal"
            key="..."
            index={-1}
            isActive={activeLineIndex === -1}
            lyric="•••"
            syncedLyrics={{
              start: 0,
              end: (parsedLyrics[0]?.start || 0) + offset
            }}
            isAutoScrolling={isAutoScrolling}
          />
        );

        if ((parsedLyrics[0]?.start || 0) !== 0) syncedLyricsLines.unshift(firstLine);
        return syncedLyricsLines;
      }

      if (!isSynced) {
        return parsedLyrics.map((line, index) => {
          return (
            <LyricLine
              playerType="normal"
              key={index}
              index={index}
              lyric={line.originalText}
              isAutoScrolling={isAutoScrolling}
              convertedLyric={line.romanizedText}
            />
          );
        });
      }
    }
    return [];
  }, [activeLineIndex, currentSongData.duration, isAutoScrolling, lyrics]);

  const pathExt = useMemo(() => {
    if (currentSongData.path) return window.api.utils.getExtension(currentSongData.path);
    return '';
  }, [currentSongData.path]);

  const isSaveLyricsBtnDisabled = useMemo(
    () => !metadataEditingSupportedExtensions.includes(pathExt),
    [pathExt]
  );

  const isSynchronizedLyricsEnhancedSynced = useMemo(
    () => lyrics && lyrics.lyrics.isSynced && isLyricsEnhancedSynced(lyrics?.lyrics.unparsedLyrics),
    [lyrics]
  );

  const goToLyricsEditor = useCallback(() => {
    let lines: LyricData[] = [{ text: '' }];
    if (lyrics) {
      const { parsedLyrics } = lyrics.lyrics;

      lines = parsedLyrics.map((lyric) => ({
        ...lyric,
        text: lyric.originalText
      }));
    }

    updateRouteState('lyrics-editor', { lyrics: lines, songId: currentSongData.songId });
    navigate({
      to: '/main-player/lyrics/editor/$songId',
      params: { songId: String(currentSongData.songId) },
      search: {
        songTitle: currentSongData.title,
        isEditingEnhancedSyncedLyrics:
          lyrics?.lyrics?.isSynced && (isSynchronizedLyricsEnhancedSynced ?? false)
      }
    });
  }, [
    currentSongData.songId,
    currentSongData.title,
    isSynchronizedLyricsEnhancedSynced,
    lyrics,
    navigate
  ]);

  if (!isOnline && !lyrics)
    return (
      <NoLyrics
        iconName="wifi_off"
        title={t('lyricsPage.noLyrics')}
        description={t('lyricsPage.noInternetDescription')}
      />
    );

  if (isLoadingLyrics)
    return (
      <NoLyrics
        iconName="hourglass_empty"
        title={t('lyricsPage.lyricsLoading')}
        description={t('lyricsPage.lyricsLoadingDescription')}
      />
    );

  return (
    <MainContainer
      noDefaultStyles
      className={`lyrics-container appear-from-bottom relative flex h-full flex-col [overflow-anchor:none]! ${
        lyrics && isOnline ? 'justify-start' : 'items-center justify-center'
      }`}
    >
      <>
        {lyrics && lyrics.lyrics.parsedLyrics.length > 0 ? (
          <>
            <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight relative flex w-full items-center justify-between py-2 pr-2 pl-8 text-2xl">
              <div className="flex max-w-[40%] items-center">
                <span className="overflow-hidden font-medium text-ellipsis whitespace-nowrap">
                  {t(
                    lyrics.source === 'IN_SONG_LYRICS'
                      ? 'lyricsPage.offlineLyricsForSong'
                      : 'lyricsPage.onlineLyricsForSong',
                    {
                      title: currentSongData.title
                    }
                  )}
                </span>
                {!lyrics.isOfflineLyricsAvailable && (
                  <span
                    className="material-icons-round-outlined ml-4 cursor-pointer text-base"
                    title="No offline lyrics found in the song."
                  >
                    help
                  </span>
                )}
              </div>
              <div className="buttons-container flex">
                <Button
                  key={10}
                  tooltipLabel={t('lyricsPage.editLyrics')}
                  className="edit-lyrics-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                  iconName="edit"
                  clickHandler={goToLyricsEditor}
                />

                {lyrics?.lyrics?.isSynced && (
                  <Button
                    key={5}
                    tooltipLabel={t(
                      `currentQueuePage.${isAutoScrolling ? 'disableAutoScrolling' : 'enableAutoScrolling'}`
                    )}
                    pendingAnimationOnDisabled
                    className="show-online-lyrics-btn text-sm! md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                    iconName={isAutoScrolling ? 'flash_off' : 'flash_on'}
                    clickHandler={() =>
                      navigate({
                        search: (prev) => ({ ...prev, isAutoScrolling: !isAutoScrolling })
                      })
                    }
                  />
                )}

                {lyrics && (lyrics.lyrics.isTranslated || lyrics.lyrics.isRomanized) && (
                  <Button
                    key={15}
                    tooltipLabel={t('lyricsPage.resetLyrics')}
                    className="reset-converted-lyrics-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                    iconName="restart_alt"
                    clickHandler={() => resetLyrics()}
                  />
                )}

                {lyrics && lyrics.source === 'IN_SONG_LYRICS' && (
                  <Button
                    key={3}
                    label={t('lyricsPage.showOnlineLyrics')}
                    className="show-online-lyrics-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                    iconName="language"
                    isDisabled={!isOnline}
                    tooltipLabel={isOnline ? undefined : t('common.noInternet')}
                    clickHandler={() => {
                      setLyricsType('ANY');
                      setLyricsRequestType('ONLINE_ONLY');
                    }}
                  />
                )}
                {lyrics && lyrics.source !== 'IN_SONG_LYRICS' && (
                  <>
                    <Button
                      key={5}
                      tooltipLabel={t('lyricsPage.refreshOnlineLyrics')}
                      pendingAnimationOnDisabled
                      className="refresh-lyrics-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                      iconName="refresh"
                      clickHandler={() => {
                        setLyricsType('ANY');
                        setLyricsRequestType('ONLINE_ONLY');
                      }}
                    />
                    <Button
                      key={3}
                      label={t('lyricsPage.showSavedLyrics')}
                      className="show-online-lyrics-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                      iconName="visibility"
                      clickHandler={() => {
                        setLyricsType('ANY');
                        setLyricsRequestType('OFFLINE_ONLY');
                      }}
                      isDisabled={!lyrics.isOfflineLyricsAvailable}
                      tooltipLabel={
                        !lyrics.isOfflineLyricsAvailable ? t('lyricsPage.noSavedLyrics') : undefined
                      }
                    />
                    <Button
                      key={4}
                      label={t('lyricsEditorSavePrompt.saveAsLrc')}
                      className="save-lrc-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                      iconName="description"
                      tooltipLabel={t('lyricsEditorSavePrompt.saveAsLrc')}
                      clickHandler={() =>
                        saveLyricsToLrcFile({ songPath: currentSongData.path, songLyrics: lyrics })
                      }
                    />
                    <Button
                      key={5}
                      label={t('lyricsEditingPage.saveLyrics')}
                      className="save-lyrics-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                      iconName="save"
                      isDisabled={isSaveLyricsBtnDisabled}
                      tooltipLabel={
                        isSaveLyricsBtnDisabled
                          ? t('lyricsEditorSavePrompt.saveLyricsNotSupported', {
                              format: pathExt
                            })
                          : undefined
                      }
                      clickHandler={() =>
                        saveLyricsToSong({ songPath: currentSongData.path, songLyrics: lyrics })
                      }
                    />
                  </>
                )}
              </div>
            </div>
            <div
              className="lyrics-lines-container flex h-full w-full! scrollbar-gutter-stable flex-col items-center overflow-y-auto px-8 py-[10vh]"
              ref={lyricsLinesContainerRef}
            >
              {lyricsComponents}
              <LyricsMetadata
                source={lyrics.source}
                link={lyrics.link}
                copyright={copyright}
                isTranslated={lyrics.lyrics.isTranslated}
              />
            </div>
          </>
        ) : (
          <NoLyrics
            iconName="release_alert"
            title={t('lyricsPage.noLyrics')}
            description={t('lyricsPage.noLyricsDescription')}
            buttons={[
              {
                label: t('lyricsPage.refreshOnlineLyrics'),
                pendingAnimationOnDisabled: true,
                className:
                  'refresh-lyrics-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0',
                iconName: 'refresh',
                clickHandler: () => {
                  setLyricsType('ANY');
                  setLyricsRequestType('ONLINE_ONLY');
                }
              },
              {
                label: t('lyricsPage.editLyrics'),
                className:
                  'edit-lyrics-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0',
                iconName: 'edit',
                clickHandler: goToLyricsEditor
              }
            ]}
          />
        )}
      </>
    </MainContainer>
  );
}
