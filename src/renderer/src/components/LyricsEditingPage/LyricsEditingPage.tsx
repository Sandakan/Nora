/* eslint-disable jsx-a11y/no-autofocus */
import roundTo from '@common/roundTo';
import Button from '@renderer/components/Button';
import EditingLyricsLine from '@renderer/components/LyricsEditingPage/EditingLyricsLine';
import LyricsEditingPageDurationCounter from '@renderer/components/LyricsEditingPage/LyricsEditingPageDurationCounter';
import MainContainer from '@renderer/components/MainContainer';
import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import { getPlayer } from '@renderer/hooks/useAudioPlayer';
import { useLyricsEditorSettings, useUiPreferences } from '@renderer/hooks/useSettings';
import { routeStateStore } from '@renderer/store/routeStateStore';
import { store } from '@renderer/store/store';
import { getRouteApi } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import {
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent
} from 'react';
import { Trans, useTranslation } from 'react-i18next';

const routeApi = getRouteApi('/main-player/lyrics/editor/$songId');

const LyricsEditorHelpPrompt = lazy(
  () => import('@renderer/components/LyricsEditingPage/LyricsEditorHelpPrompt')
);
const SensitiveActionConfirmPrompt = lazy(
  () => import('@renderer/components/SensitiveActionConfirmPrompt')
);
const LyricsEditorSettingsPrompt = lazy(
  () => import('@renderer/components/LyricsEditingPage/LyricsEditorSettingsPrompt')
);
const LyricsEditorSavePrompt = lazy(
  () => import('@renderer/components/LyricsEditingPage/LyricsEditorSavePrompt')
);
const PageFocusPrompt = lazy(
  () => import('@renderer/components/LyricsEditingPage/PageFocusPrompt')
);

/**
 * Renders the lyrics editor page for a specific song, providing UI for viewing and editing lyric
 * lines, playback controls, context menu actions, and keyboard shortcuts.
 *
 * The component reads song and user settings from global stores, subscribes to player position
 * updates for syncing timestamps, and manages internal editing state and focus. It exposes controls
 * to play/stop editing, save or reset lyrics, open settings/help prompts, and displays an overlay
 * when the editing song does not match the currently playing song.
 *
 * @returns The React element representing the lyrics editing route/page.
 */
export default function LyricsEditingPage() {
  const currentSongData = useSelector(store, (state) => state.currentSongData);
  const {
    lyricsEditorSettings: { offset = 0 }
  } = useLyricsEditorSettings();
  const { preferences } = useUiPreferences();
  const playbackRate = useSelector(store, (state) => state.player.playbackRate);

  const { changePromptMenuData, playSong, updateContextMenuData } = useContext(AppUpdateContext);
  const { t } = useTranslation();
  const { songId } = routeApi.useParams({
    select: (params) => ({ songId: Number(params.songId) })
  });
  const { songTitle, isEditingEnhancedSyncedLyrics } = routeApi.useSearch();

  const lyrics = useSelector(routeStateStore, (state) => {
    const data = state['lyrics-editor'];

    if (data?.songId === songId) return data.lyrics || [];
    return [];
  });
  const songPositionRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [lyricsLines, setLyricsLines] = useState<ExtendedEditingLyricsLineData[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const isTheEditingSongTheCurrSong = useMemo(
    () => currentSongData.songId === songId,
    [currentSongData.songId, songId]
  );

  useEffect(() => {
    if (changePromptMenuData && !preferences?.doNotShowHelpPageOnLyricsEditorStartUp) {
      changePromptMenuData(true, <LyricsEditorHelpPrompt showDoNotShowAgainCheckbox />);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (lyrics) {
      const lines: ExtendedEditingLyricsLineData[] = lyrics.map((lineData, index) => ({
        ...lineData,
        text:
          typeof lineData.text === 'string'
            ? lineData.text.trim()
            : lineData.text.map((val) => ({ ...val, isActive: false })),
        index,
        isActive: false
      }));

      setLyricsLines(lines);
    }
  }, [isEditingEnhancedSyncedLyrics, lyrics]);

  useEffect(() => {
    const durationUpdateFunction = (ev: Event) => {
      if ('detail' in ev && !Number.isNaN(ev.detail)) {
        const songPosition = ev.detail as number;
        const roundedSongPostion = roundTo(songPosition + offset, 2);

        songPositionRef.current = roundedSongPostion;
      }
    };

    document.addEventListener('player/positionChange', durationUpdateFunction);

    return () => {
      document.removeEventListener('player/positionChange', durationUpdateFunction);
    };
  }, [offset]);

  const lyricsLineComponents = useMemo(() => {
    return lyricsLines.map((lyricsLine, index) => {
      const key =
        typeof lyricsLine.text === 'string'
          ? `${index}-${lyricsLine.text}`
          : `${index}-${lyricsLine.text.map((line) => line.text).join(' ')}`;

      return (
        <EditingLyricsLine
          isActive={lyricsLine.isActive}
          text={lyricsLine.text}
          index={index}
          key={key}
          start={lyricsLine.start}
          end={lyricsLine.end}
          updateLineData={(callback) => {
            setLyricsLines((prevLyricsLines) => {
              const updatedLyricsLines = callback(prevLyricsLines);
              return updatedLyricsLines.slice();
            });
          }}
          isPlaying={isPlaying}
        />
      );
    });
  }, [isPlaying, lyricsLines]);

  const updateTextActiveStatus = useCallback(
    <T extends { isActive: boolean; end?: number; start?: number }>(
      textLine: T[],
      shiftKeyEnabled: boolean,
      roundedSongPosition: number
    ) => {
      const slicedPrevTextLine = textLine.slice();
      const lastActiveTextIndex = textLine.findIndex((val) => val.isActive);

      if (shiftKeyEnabled) {
        if (lastActiveTextIndex !== -1) {
          slicedPrevTextLine[lastActiveTextIndex].isActive =
            !slicedPrevTextLine[lastActiveTextIndex].isActive;
        }
        if (lastActiveTextIndex - 1 >= 0) {
          slicedPrevTextLine[lastActiveTextIndex - 1].isActive =
            !slicedPrevTextLine[lastActiveTextIndex - 1].isActive;
        }
      } else {
        if (lastActiveTextIndex !== -1) {
          slicedPrevTextLine[lastActiveTextIndex].isActive =
            !slicedPrevTextLine[lastActiveTextIndex].isActive;
          slicedPrevTextLine[lastActiveTextIndex].end = roundedSongPosition;
        }
        if (lastActiveTextIndex + 1 !== slicedPrevTextLine.length) {
          slicedPrevTextLine[lastActiveTextIndex + 1].isActive =
            !slicedPrevTextLine[lastActiveTextIndex + 1].isActive;
          slicedPrevTextLine[lastActiveTextIndex + 1].start = roundedSongPosition;
        }
      }

      return slicedPrevTextLine;
    },
    []
  );

  const handleShortcuts = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter') {
        e.stopPropagation();

        const player = getPlayer();
        const exactPosition = player.getExactCurrentTime();
        const roundedSongPosition = roundTo(exactPosition + offset, 2);
        songPositionRef.current = roundedSongPosition;

        setLyricsLines((prevLines) => {
          const slicedPrevLines = prevLines.slice();
          const lastActiveLineIndex = prevLines.findIndex((val) => val.isActive);

          const textLine = slicedPrevLines[lastActiveLineIndex]?.text;
          if (Array.isArray(textLine) && !textLine.at(-1)?.isActive) {
            slicedPrevLines[lastActiveLineIndex].text = updateTextActiveStatus(
              textLine,
              e.shiftKey,
              roundedSongPosition
            );
          } else {
            if (e.shiftKey) {
              if (lastActiveLineIndex !== -1) {
                slicedPrevLines[lastActiveLineIndex].isActive =
                  !slicedPrevLines[lastActiveLineIndex].isActive;
              }
              if (lastActiveLineIndex - 1 >= 0) {
                slicedPrevLines[lastActiveLineIndex - 1].isActive =
                  !slicedPrevLines[lastActiveLineIndex - 1].isActive;
              }
            } else {
              if (lastActiveLineIndex !== -1) {
                slicedPrevLines[lastActiveLineIndex].isActive =
                  !slicedPrevLines[lastActiveLineIndex].isActive;
                slicedPrevLines[lastActiveLineIndex].end = roundedSongPosition;
              }
              if (lastActiveLineIndex + 1 !== slicedPrevLines.length) {
                slicedPrevLines[lastActiveLineIndex + 1].isActive =
                  !slicedPrevLines[lastActiveLineIndex + 1].isActive;
                slicedPrevLines[lastActiveLineIndex + 1].start = roundedSongPosition;
              }
            }

            if (Array.isArray(textLine))
              slicedPrevLines[lastActiveLineIndex].text = updateTextActiveStatus(
                textLine,
                e.shiftKey,
                roundedSongPosition
              );
          }

          return slicedPrevLines;
        });
      }

      return undefined;
    },
    [offset, updateTextActiveStatus]
  );

  const moreOptionsContextMenuItems = useMemo((): ContextMenuItem[] => {
    return [
      {
        label: t('common.help'),
        iconName: 'help',
        iconClassName: 'material-icons-round-outlined',
        handlerFunction: () => changePromptMenuData(true, <LyricsEditorHelpPrompt />)
      },
      {
        label: '',
        isContextMenuItemSeperator: true,
        handlerFunction: () => true
      },
      {
        label: t('lyricsEditingPage.resetLyrics'),
        iconName: 'restart_alt',
        iconClassName: 'material-icons-round-outlined',
        handlerFunction: () => {
          changePromptMenuData(
            true,
            <SensitiveActionConfirmPrompt
              title={t('lyricsEditingPage.resetLyricsConfirm')}
              content={
                <Trans
                  i18nKey="lyricsEditingPage.resetLyricsConfirmMessage"
                  components={{
                    br: <br />,
                    p: <p />,
                    span: <span className="text-font-color-crimson font-medium" />
                  }}
                />
              }
              confirmButton={{
                label: t('lyricsEditingPage.resetLyrics'),
                clickHandler: () => {
                  const lines: ExtendedEditingLyricsLineData[] = lyrics.map((lineData, index) => ({
                    ...lineData,
                    text:
                      typeof lineData.text === 'string'
                        ? lineData.text
                        : lineData.text.map((val) => ({
                            ...val,
                            isActive: false
                          })),
                    index,
                    isActive: false
                  }));
                  setLyricsLines(lines);
                }
              }}
            />
          );
        }
      }
    ];
  }, [changePromptMenuData, lyrics, t]);

  return (
    <MainContainer
      className="appear-from-bottom text-font-color-black dark:text-font-color-white relative h-full! overflow-hidden pb-0!"
      onKeyDown={handleShortcuts}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      ref={containerRef}
      focusable
      autoFocus
    >
      {!isTheEditingSongTheCurrSong && (
        <div className="bg-background-color-1/25 dark:bg-dark-background-color-1/25 absolute z-10 flex h-full w-full flex-col items-center justify-center pr-8">
          <span className="material-icons-round-outlined text-font-color-highlight dark:text-dark-font-color-highlight text-5xl">
            error
          </span>
          <p className="text-font-color-highlight dark:text-dark-font-color-highlight mt-2 text-3xl font-medium">
            {t('lyricsEditingPage.incorrectSongTitle')}
          </p>
          <p>{t('lyricsEditingPage.incorrectSongMessage', { title: songTitle })}</p>
          <Button
            label={t('common.play')}
            iconName="play_arrow"
            className="mt-4 mr-0!"
            clickHandler={() => songId && playSong(songId)}
          />
        </div>
      )}
      <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight mt-1 mb-8 flex items-center pr-4 text-3xl font-medium">
        <div className="gap-4s container grid grid-cols-[clamp(5rem,1fr,10rem)_1fr] items-center">
          {t('lyricsEditingPage.lyricsEditor')}{' '}
          <div className="other-stats-container text-font-color-black dark:text-font-color-white truncate text-xs">
            <span>
              {t('lyricsEditingPage.playbackSpeed')} : {playbackRate}x
            </span>
            <span className="mx-2">&bull;</span>
            <LyricsEditingPageDurationCounter offset={offset} />
          </div>
        </div>
        <div className="other-controls-container flex">
          <Button
            className="more-options-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
            iconName="more_horiz"
            isDisabled={!isTheEditingSongTheCurrSong}
            clickHandler={(e) => {
              e.stopPropagation();
              const button = e.currentTarget;
              const { x, y } = button.getBoundingClientRect();
              updateContextMenuData(true, moreOptionsContextMenuItems, x + 10, y + 50);
            }}
            tooltipLabel={t('common.moreOptions')}
            onContextMenu={(e) => {
              e.preventDefault();
              updateContextMenuData(true, moreOptionsContextMenuItems, e.pageX, e.pageY);
            }}
          />
          <Button
            label={t('lyricsEditingPage.saveLyrics')}
            className="select-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
            iconName="save_as"
            iconClassName="material-icons-round-outlined"
            isDisabled={!isTheEditingSongTheCurrSong}
            clickHandler={() =>
              changePromptMenuData(
                true,
                <LyricsEditorSavePrompt
                  lyricsLines={lyricsLines}
                  currentSongData={currentSongData}
                  isEditingEnhancedSyncedLyrics={isEditingEnhancedSyncedLyrics}
                />
              )
            }
          />
          <Button
            label={t(`lyricsEditingPage.${isPlaying ? 'stopAndEditLyrics' : 'playLyrics'}`)}
            className="select-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
            iconName={isPlaying ? 'edit' : 'play_arrow'}
            iconClassName="material-icons-round"
            isDisabled={!isTheEditingSongTheCurrSong}
            clickHandler={() => setIsPlaying((prevState) => !prevState)}
          />
          <Button
            label={t('lyricsEditingPage.configure')}
            className="select-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
            iconName="settings"
            iconClassName="material-icons-round-outlined"
            isDisabled={!isTheEditingSongTheCurrSong}
            clickHandler={() => changePromptMenuData(true, <LyricsEditorSettingsPrompt />)}
          />
        </div>
      </div>
      <div
        className={`lyrics-container flex h-full [scrollbar-gutter:stable] flex-col items-center overflow-auto py-10 pr-6 transition-[background,opacity] ${
          !isTheEditingSongTheCurrSong && 'opacity-10'
        }`}
      >
        {lyricsLineComponents}
      </div>

      <PageFocusPrompt
        isFocused={isFocused}
        isPlaying={isPlaying}
        isTheEditingSongTheCurrSong={isTheEditingSongTheCurrSong}
      />
    </MainContainer>
  );
}
