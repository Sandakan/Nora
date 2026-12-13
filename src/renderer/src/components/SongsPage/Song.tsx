import { type DraggableProvided } from '@hello-pangea/dnd';
import { useSongReactionButton } from '@renderer/hooks/useSongReactionButton';
/* eslint-disable jsx-a11y/no-static-element-interactions */
/* eslint-disable jsx-a11y/click-events-have-key-events */
import {
  type CSSProperties,
  type ForwardedRef,
  forwardRef,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { useTranslation } from 'react-i18next';

import { AppUpdateContext } from '../../contexts/AppUpdateContext';
import Img from '../Img';
import MultipleSelectionCheckbox from '../MultipleSelectionCheckbox';

const AddSongsToPlaylistsPrompt = lazy(() => import('./AddSongsToPlaylistsPrompt'));
const BlacklistSongConfrimPrompt = lazy(() => import('./BlacklistSongConfirmPrompt'));
const DeleteSongsFromSystemConfrimPrompt = lazy(
  () => import('./DeleteSongsFromSystemConfrimPrompt')
);

import { useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';

import { appPreferences } from '../../../../../package.json';
import DefaultSongCover from '../../assets/images/webp/song_cover_default.webp';
import { useQueueOperations } from '../../hooks/useQueueOperations';
import { useUiPreferences } from '../../hooks/useSettings';
import { store } from '../../store/store';
import Button from '../Button';
import NavLink from '../NavLink';
import SongArtist from './SongArtist';

interface SongProp {
  songId: number;
  artworkPaths: ArtworkPaths;
  title: string;
  artists?: { name: string; artistId: number }[];
  album?: { name: string; albumId: number };
  duration: number;
  year?: number;
  path: string;
  isBlacklisted?: boolean;
  additionalContextMenuItems?: ContextMenuItem[];
  index: number;
  trackNo?: number | string;
  isIndexingSongs: boolean;
  reaction: SongReaction;
  className?: string;
  onPlayClick?: (currSongId: number) => void;
  style?: CSSProperties;
  isDraggable?: boolean;
  provided?: DraggableProvided;
  selectAllHandler?: (_upToId?: number) => void;
}

const Song = forwardRef((props: SongProp, ref: ForwardedRef<HTMLDivElement>) => {
  const currentSongData = useSelector(store, (state) => state.currentSongData);
  const isCurrentSongPlaying = useSelector(store, (state) => state.player.isCurrentSongPlaying);
  const { preferences } = useUiPreferences();
  const bodyBackgroundImage = useSelector(store, (state) => state.bodyBackgroundImage);
  const isMultipleSelectionEnabled = useSelector(
    store,
    (state) => state.multipleSelectionsData.isEnabled
  );
  const multipleSelectionsData = useSelector(store, (state) => state.multipleSelectionsData);

  const {
    playSong,
    updateContextMenuData,
    changePromptMenuData,
    addNewNotifications,
    setCurrentSongReaction,
    toggleMultipleSelections,
    updateMultipleSelections,
    createQueue
  } = useContext(AppUpdateContext);
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Queue operations for context menu actions
  const { addToNext, addToEnd } = useQueueOperations();

  const {
    index,
    songId,
    duration,
    artworkPaths,
    isIndexingSongs,
    isBlacklisted = false,
    path,
    title,
    additionalContextMenuItems,
    artists,
    album,
    style,
    year,
    trackNo,
    selectAllHandler,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    provided = {} as any,
    onPlayClick
  } = props;

  const [reaction, setReaction] = useState<SongReaction>(props.reaction);
  const [isSongPlaying, setIsSongPlaying] = useState(false);
  const clickTimeoutRef = useRef<NodeJS.Timeout>(undefined);

  const isAFavorite = reaction === 'liked';
  const isDisliked = reaction === 'disliked';

  useEffect(() => {
    setIsSongPlaying(() => currentSongData?.songId === songId && isCurrentSongPlaying);
  }, [currentSongData?.songId, isCurrentSongPlaying, songId]);

  useEffect(() => {
    setReaction(() => {
      if (currentSongData?.songId === songId) return currentSongData.reaction;
      return props.reaction;
    });
  }, [currentSongData?.songId, currentSongData?.reaction, songId, props.reaction]);

  const handlePlayBtnClick = useCallback(() => {
    if (onPlayClick) return onPlayClick(songId);
    return playSong(songId);
  }, [onPlayClick, playSong, songId]);

  const applySongReaction = useCallback(
    async (targetSongIds: number[], targetReaction?: SongReaction) => {
      try {
        const res = await window.api.playerControls.setSongReaction(targetSongIds, targetReaction);
        if (!res) return;

        const nextReactionForSong: SongReaction | undefined = res.liked.includes(songId)
          ? 'liked'
          : res.disliked.includes(songId)
            ? 'disliked'
            : res.neutral.includes(songId)
              ? 'neutral'
              : undefined;

        if (nextReactionForSong) {
          setReaction(nextReactionForSong);
        }

        if (currentSongData.songId) {
          const currentNextReaction: SongReaction | undefined = res.liked.includes(
            currentSongData.songId
          )
            ? 'liked'
            : res.disliked.includes(currentSongData.songId)
              ? 'disliked'
              : res.neutral.includes(currentSongData.songId)
                ? 'neutral'
                : undefined;

          if (currentNextReaction) {
            setCurrentSongReaction(currentNextReaction, true);
            if (currentNextReaction === 'disliked') {
              void window.api.playback.skipNextIfAvailable();
            }
          }
        }
      } catch (err) {
        console.error(err);
        addNewNotifications([
          {
            id: `toggleReactionError-${songId}`,
            content: t(
              targetReaction === 'disliked' ? 'song.toggleDislikeFailed' : 'song.toggleLikeFailed'
            ),
            iconName: 'error',
            duration: 5000
          }
        ]);
      }
    },
    [addNewNotifications, currentSongData.songId, setCurrentSongReaction, songId, t]
  );

  const {
    displayedReaction,
    handleClick: handleReactionClick,
    handleDoubleClick: handleReactionDoubleClick,
    handleContextMenu: handleReactionContextMenu,
    handleMouseEnter: handleReactionMouseEnter,
    handleMouseLeave: handleReactionMouseLeave
  } = useSongReactionButton({
    songId,
    reaction,
    onCommitReaction: (nextReaction) => applySongReaction([songId], nextReaction)
  });

  const isButtonFavorite = displayedReaction === 'liked';
  const isButtonDisliked = displayedReaction === 'disliked';

  const { minutes, seconds } = useMemo(() => {
    const addZero = (num: number) => {
      if (num < 10) return `0${num}`;
      return num.toString();
    };

    const min = Math.floor((duration || 0) / 60);
    const sec = Math.floor((duration || 0) % 60);

    return {
      minutes: Number.isNaN(min) ? undefined : addZero(min),
      seconds: Number.isNaN(sec) ? undefined : addZero(sec)
    };
  }, [duration]);

  const isAMultipleSelection = useMemo(() => {
    if (!multipleSelectionsData.isEnabled) return false;
    if (multipleSelectionsData.selectionType !== 'songs') return false;
    if (multipleSelectionsData.multipleSelections.length <= 0) return false;
    if (multipleSelectionsData.multipleSelections.some((selectionId) => selectionId === songId))
      return true;
    return false;
  }, [
    multipleSelectionsData.isEnabled,
    multipleSelectionsData.selectionType,
    multipleSelectionsData.multipleSelections,
    songId
  ]);

  const songArtists = useMemo(() => {
    if (Array.isArray(artists) && artists.length > 0) {
      return artists
        .map((artist, i) => {
          const arr = [
            <SongArtist
              key={artist.artistId}
              artistId={artist.artistId}
              name={artist.name}
              className={`${
                (currentSongData.songId === songId || isAMultipleSelection) &&
                'dark:text-font-color-black!'
              }`}
            />
          ];

          if ((artists?.length ?? 1) - 1 !== i)
            arr.push(
              <span key={`separator-${artist.artistId || i}`} className="mr-1">
                ,
              </span>
            );

          return arr;
        })
        .flat();
    }
    return <span className="text-xs font-normal">{t('common.unknownArtist')}</span>;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artists, currentSongData.songId, isAMultipleSelection, songId]);

  const goToSongInfoPage = useCallback(
    () => navigate({ to: '/main-player/songs/$songId', params: { songId: String(songId) } }),
    [navigate, songId]
  );

  const contextMenuItems: ContextMenuItem[] = useMemo(() => {
    const isMultipleSelectionsEnabled =
      multipleSelectionsData.selectionType === 'songs' &&
      multipleSelectionsData.multipleSelections.length !== 1 &&
      isAMultipleSelection;

    const { multipleSelections: songIds } = multipleSelectionsData;

    const items: ContextMenuItem[] = [
      {
        label: 'Hr',
        isContextMenuItemSeperator: true,
        handlerFunction: () => true,
        isDisabled: additionalContextMenuItems === undefined
      },
      {
        label: t('common.play'),
        handlerFunction: () => {
          handlePlayBtnClick();
          toggleMultipleSelections(false);
        },
        iconName: 'play_arrow',
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: t('common.createAQueue'),
        handlerFunction: () => {
          createQueue(songIds, 'songs', false, undefined, true);
          toggleMultipleSelections(false);
        },
        iconName: 'queue_music',
        isDisabled: !isMultipleSelectionsEnabled
      },
      {
        label: t(`common.${isMultipleSelectionsEnabled ? 'playNextAll' : 'playNext'}`),
        iconName: 'shortcut',
        handlerFunction: () => {
          if (isMultipleSelectionsEnabled) {
            // Add multiple songs to play next (keeps duplicates)
            addToNext(songIds, { removeDuplicates: false });
            addNewNotifications([
              {
                id: `${title}PlayNext`,
                content: t('notifications.playingNextSongsWithCount', {
                  count: songIds.length
                }),
                iconName: 'shortcut'
              }
            ]);
          } else {
            // Add single song to play next (keeps duplicates)
            addToNext([songId], { removeDuplicates: false });
            addNewNotifications([
              {
                id: `${title}PlayNext`,
                content: t('notifications.playingNext', { title }),
                iconName: 'shortcut'
              }
            ]);
          }
          toggleMultipleSelections(false);
        }
      },
      {
        label: t('common.addToQueue'),
        iconName: 'queue',
        handlerFunction: () => {
          if (isMultipleSelectionsEnabled) {
            // Add multiple songs to end (keeps duplicates)
            addToEnd(songIds, { removeDuplicates: false });
            addNewNotifications([
              {
                id: `${songIds.length}AddedToQueueFromMultiSelection`,
                content: t('notifications.addedToQueue', {
                  count: songIds.length
                }),
                iconName: 'add'
              }
            ]);
          } else {
            // Add single song to end (keeps duplicates)
            addToEnd([songId], { removeDuplicates: false });
            addNewNotifications([
              {
                id: `${title}AddedToQueue`,
                content: t('notifications.addedToQueue', {
                  count: 1
                }),
                icon: (
                  <Img
                    src={artworkPaths?.optimizedArtworkPath || DefaultSongCover}
                    loading="lazy"
                    alt="Song Artwork"
                  />
                )
              }
            ]);
          }
          toggleMultipleSelections(false);
        }
      },
      {
        label: t('song.startSongRadio', 'Start Song Radio'),
        iconName: 'radio',
        handlerFunction: async () => {
          try {
            const radioSongIds = await window.api.recommendations.getSongRadioQueue(songId);
            createQueue([songId, ...radioSongIds], 'songs', false, undefined, false);
            playSong(songId, true);
            addNewNotifications([
              {
                id: `${title}SongRadioStarted`,
                content: t('notifications.songRadioStarted', `Started Song Radio for '${title}'`),
                icon: (
                  <Img
                    src={artworkPaths?.optimizedArtworkPath || DefaultSongCover}
                    loading="lazy"
                    alt="Song Artwork"
                  />
                )
              }
            ]);
          } catch (err) {
            console.error('Failed to start song radio:', err);
          }
          toggleMultipleSelections(false);
        },
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: isMultipleSelectionsEnabled
          ? t('song.toggleLikeSongs')
          : t(`song.${isAFavorite ? 'unlikeSong' : 'likeSong'}`),
        iconName: 'favorite',
        iconClassName: isMultipleSelectionsEnabled
          ? 'material-icons-round-outlined mr-4 text-xl'
          : isAFavorite
            ? 'material-icons-round mr-4 text-xl'
            : 'material-icons-round-outlined mr-4 text-xl',
        handlerFunction: () => {
          applySongReaction(
            isMultipleSelectionsEnabled ? [...songIds] : [songId],
            isMultipleSelectionsEnabled ? undefined : isAFavorite ? 'neutral' : 'liked'
          );
          toggleMultipleSelections(false);
        }
      },
      {
        label: isMultipleSelectionsEnabled
          ? t('song.toggleDislikeSongs')
          : t(`song.${isDisliked ? 'undislikeSong' : 'dislikeSong'}`),
        iconName: 'heart_broken',
        iconClassName: isMultipleSelectionsEnabled
          ? 'material-icons-round-outlined mr-4 text-xl'
          : isDisliked
            ? 'material-icons-round mr-4 text-xl'
            : 'material-icons-round-outlined mr-4 text-xl',
        handlerFunction: () => {
          applySongReaction(
            isMultipleSelectionsEnabled ? [...songIds] : [songId],
            isMultipleSelectionsEnabled ? 'disliked' : isDisliked ? 'neutral' : 'disliked'
          );
          toggleMultipleSelections(false);
        }
      },
      {
        label: t('song.addToPlaylists'),
        iconName: 'playlist_add',
        handlerFunction: () => {
          changePromptMenuData(
            true,
            <AddSongsToPlaylistsPrompt
              songIds={isAMultipleSelection ? songIds : [songId]}
              title={title}
            />
          );
          toggleMultipleSelections(false);
        }
      },
      {
        label: t(`common.${isAMultipleSelection ? 'unselect' : 'select'}`),
        iconName: 'checklist',
        handlerFunction: () => {
          if (isMultipleSelectionEnabled) {
            updateMultipleSelections(songId, 'songs', isAMultipleSelection ? 'remove' : 'add');
          } else toggleMultipleSelections(!isAMultipleSelection, 'songs', [songId]);
        }
      },
      // {
      //   label: 'Select/Unselect All',
      //   iconName: 'checklist',
      //   isDisabled: !selectAllHandler,
      //   handlerFunction: () => selectAllHandler && selectAllHandler(),
      // },
      {
        label: 'Hr',
        isContextMenuItemSeperator: true,
        handlerFunction: () => true,
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: t('song.showInFileExplorer'),
        class: 'reveal-file-explorer',
        iconName: 'folder_open',
        handlerFunction: () => window.api.songUpdates.revealSongInFileExplorer(songId),
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: t('common.info'),
        class: 'info',
        iconName: 'info',
        iconClassName: 'material-icons-round-outlined',
        handlerFunction: goToSongInfoPage,
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: t('song.goToAlbum'),
        iconName: 'album',
        handlerFunction: () =>
          album &&
          navigate({
            to: '/main-player/albums/$albumId',
            params: { albumId: String(album.albumId) }
          }),
        isDisabled: !album
      },
      {
        label: t('song.editSongTags'),
        class: 'edit',
        iconName: 'edit',
        handlerFunction: () =>
          navigate({
            to: '/main-player/songs/$songId/edit',
            params: { songId: String(songId) }
          }),
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: t('song.reparseSong'),
        class: 'sync',
        iconName: 'sync',
        handlerFunction: () => window.api.songUpdates.reParseSong(path),
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: 'Hr',
        isContextMenuItemSeperator: true,
        handlerFunction: () => true,
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: t(`song.${isBlacklisted ? 'deblacklist' : 'blacklistSong'}`, {
          count: 1
        }),
        iconName: isBlacklisted ? 'settings_backup_restore' : 'block',
        handlerFunction: () => {
          if (isBlacklisted)
            window.api.audioLibraryControls
              .restoreBlacklistedSongs([songId])
              .catch((err) => console.error(err));
          else if (preferences.doNotShowBlacklistSongConfirm)
            window.api.audioLibraryControls
              .blacklistSongs([songId])
              .then(() =>
                addNewNotifications([
                  {
                    id: `${title}Blacklisted`,
                    duration: 5000,
                    content: t('notifications.songBlacklisted', { title }),
                    iconName: 'block'
                  }
                ])
              )
              .catch((err) => console.error(err));
          else
            changePromptMenuData(
              true,
              <BlacklistSongConfrimPrompt title={title} songIds={[songId]} />
            );
          return toggleMultipleSelections(false);
        },
        isDisabled: isMultipleSelectionsEnabled
      },
      {
        label: t('song.delete'),
        iconName: 'delete',
        handlerFunction: () => {
          changePromptMenuData(
            true,
            <DeleteSongsFromSystemConfrimPrompt
              songIds={isMultipleSelectionsEnabled ? songIds : [songId]}
            />
          );
          toggleMultipleSelections(false);
        }
      }
    ];

    if (additionalContextMenuItems) items.unshift(...additionalContextMenuItems);

    return items;
  }, [
    multipleSelectionsData,
    isAMultipleSelection,
    additionalContextMenuItems,
    t,
    isAFavorite,
    isDisliked,
    applySongReaction,
    goToSongInfoPage,
    album,
    isBlacklisted,
    handlePlayBtnClick,
    toggleMultipleSelections,
    createQueue,
    playSong,
    addToNext,
    addToEnd,
    addNewNotifications,
    title,
    songId,
    artworkPaths?.optimizedArtworkPath,
    changePromptMenuData,
    isMultipleSelectionEnabled,
    updateMultipleSelections,
    navigate,
    path,
    preferences.doNotShowBlacklistSongConfirm
  ]);

  const contextMenuItemData: ContextMenuAdditionalData =
    isMultipleSelectionEnabled &&
    multipleSelectionsData.selectionType === 'songs' &&
    isAMultipleSelection
      ? {
          title: t('song.selectedSongCount', {
            count: multipleSelectionsData.multipleSelections.length
          }),
          artworkPath: DefaultSongCover
        }
      : {
          title: title || t('common.unknownTitle'),
          subTitle: artists?.map((artist) => artist.name).join(', ') ?? t('common.unknownArtist'),
          artworkPath: artworkPaths?.optimizedArtworkPath || DefaultSongCover
        };

  return (
    <div
      style={style}
      data-index={index}
      {...provided?.draggableProps}
      {...provided?.dragHandleProps}
      className={`${songId} group relative mr-4 mb-2 flex h-13 w-[98%] overflow-hidden rounded-lg p-[0.2rem] px-2 -outline-offset-2 transition-[background,color,opacity] ease-in-out focus-visible:outline! ${
        currentSongData.songId === songId || isAMultipleSelection
          ? bodyBackgroundImage
            ? `bg-background-color-3/70 text-font-color-black dark:bg-dark-background-color-3/70 shadow-lg backdrop-blur-md`
            : 'bg-background-color-3 text-font-color-black dark:bg-dark-background-color-3 shadow-lg'
          : bodyBackgroundImage
            ? `bg-background-color-2/70 hover:bg-background-color-2! dark:bg-dark-background-color-2/70 dark:hover:bg-dark-background-color-2! backdrop-blur-md`
            : `odd:bg-background-color-2/70 hover:!bg-background-color-2 dark:odd:bg-dark-background-color-2/50 dark:hover:!bg-dark-background-color-2 ${
                (index + 1) % 2 === 1
                  ? 'bg-background-color-2/70! dark:bg-dark-background-color-2/50!'
                  : 'bg-background-color-1! dark:bg-dark-background-color-1!'
              }`
      } ${!isAMultipleSelection && isBlacklisted && 'opacity-30!'}`}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        updateContextMenuData(true, contextMenuItems, e.pageX, e.pageY, contextMenuItemData);
      }}
      onClick={(e) => {
        e.preventDefault();
        if (e.getModifierState('Shift') === true && selectAllHandler) selectAllHandler(songId);
        else if (e.getModifierState('Control') === true && !isMultipleSelectionEnabled)
          toggleMultipleSelections(!isAMultipleSelection, 'songs', [songId]);
        else if (isMultipleSelectionEnabled && multipleSelectionsData.selectionType === 'songs')
          updateMultipleSelections(songId, 'songs', isAMultipleSelection ? 'remove' : 'add');
      }}
      onDoubleClick={() => {
        if (clickTimeoutRef.current) clearTimeout(clickTimeoutRef.current);
        handlePlayBtnClick();
      }}
      ref={ref}
    >
      <div
        className={`song-cover-and-play-btn-container flex w-[clamp(6rem,15%,9rem)] shrink-0 items-center justify-center ${
          !isIndexingSongs && 'w-[clamp(4rem,10%,6rem)]!'
        }`}
      >
        {isMultipleSelectionEnabled && multipleSelectionsData.selectionType === 'songs' ? (
          <div className="bg-background-color-1 text-font-color-highlight dark:bg-dark-background-color-1 dark:text-dark-background-color-3 relative mx-1 flex h-fit items-center rounded-lg p-1">
            <MultipleSelectionCheckbox id={songId} selectionType="songs" />
          </div>
        ) : isBlacklisted ? (
          <div
            className={`relative mr-2 flex h-full items-center justify-center ${
              index < 10
                ? 'min-w-7'
                : index < 100
                  ? 'min-w-10'
                  : index < 1000
                    ? 'min-w-12'
                    : 'min-w-15'
            }`}
            title={t('notifications.songBlacklisted', { title })}
          >
            <span
              className={`material-icons-round text-font-color-black dark:text-font-color-white mx-2 text-2xl ${
                currentSongData.songId === songId && 'dark:text-font-color-black!'
              } `}
            >
              block
            </span>
          </div>
        ) : isIndexingSongs || (trackNo && preferences.showTrackNumberAsSongIndex) ? (
          <div
            className={`bg-background-color-1 text-font-color-highlight group-even:bg-background-color-2/75 group-hover:bg-background-color-1 dark:bg-dark-background-color-1 dark:text-dark-background-color-3 dark:group-even:bg-dark-background-color-2/50 dark:group-hover:bg-dark-background-color-1 relative mx-1 flex items-center justify-center rounded-2xl px-3 py-1 text-center ${
              index < 10
                ? 'min-w-7'
                : index < 100
                  ? 'min-w-10'
                  : index < 1000
                    ? 'min-w-12'
                    : 'min-w-15'
            }`}
          >
            <span className="min-w-2 text-sm leading-tight font-medium">
              {trackNo ?? index + 1}
            </span>
          </div>
        ) : (
          ''
        )}
        <div
          className={`song-cover-container relative mr-4 ml-2 flex h-[90%] min-w-12 flex-row items-center justify-center overflow-hidden rounded-md ${
            (isIndexingSongs || isMultipleSelectionEnabled || isBlacklisted) && 'sm:hidden'
          }`}
        >
          <div className="play-btn-container absolute top-1/2 left-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center">
            <Button
              className="m-0! rounded-none! border-0! bg-transparent p-0! outline-offset-1 transition-colors! hover:bg-transparent focus-visible:outline! dark:bg-transparent dark:hover:bg-transparent"
              iconClassName={`text-3xl! text-font-color-white/0 leading-none! ${
                currentSongData.songId === songId && 'text-font-color-white/100'
              } group-focus-within:text-font-color-white/100 group-hover:text-font-color-white/100 ${
                isSongPlaying && 'text-font-color-white/75!'
              }`}
              clickHandler={handlePlayBtnClick}
              iconName={isSongPlaying ? 'pause_circle' : 'play_circle'}
            />
          </div>
          <Img
            src={artworkPaths?.optimizedArtworkPath || DefaultSongCover}
            loading="eager"
            alt="Song cover"
            className={`aspect-square max-h-full min-w-full object-contain py-[0.1rem] transition-[filter]! duration-300 group-focus-within:brightness-50 group-hover:brightness-50 ${
              isSongPlaying ? 'brightness-50' : ''
            }`}
            enableImgFadeIns={false}
          />
        </div>
      </div>
      <div
        className={`song-info-container text-font-color-black dark:text-font-color-white grid grow grid-cols-[35%_2fr_1fr_minmax(4rem,5rem)_minmax(4.5rem,6.5rem)] items-center gap-3 sm:grid-cols-[45%_1fr_minmax(4.5rem,6rem)] sm:gap-2 lg:grid-cols-[40%_1fr_minmax(4rem,5rem)_minmax(4.5rem,6.5rem)] lg:gap-0! ${
          (currentSongData.songId === songId || isAMultipleSelection) &&
          'dark:text-font-color-black!'
        }`}
      >
        <NavLink
          to="/main-player/songs/$songId"
          params={{ songId: String(songId) }}
          title={title}
          className="song-title truncate text-base font-normal outline-offset-1 transition-none focus-visible:outline!"
          disabled={isMultipleSelectionEnabled}
        >
          {window.api.properties.isInDevelopment && `(${songId})`} {title}
        </NavLink>
        <div className="song-artists w-full truncate text-xs font-normal transition-none">
          {songArtists}
        </div>
        <div className="song-album w-full truncate text-xs transition-none sm:hidden md:hidden lg:hidden">
          {album?.name ? (
            <NavLink
              to="/main-player/albums/$albumId"
              params={{ albumId: String(album?.albumId) }}
              disabled={album?.albumId === undefined || isMultipleSelectionEnabled}
              className="cursor-pointer -outline-offset-1 hover:underline focus-visible:outline!"
              title={album.name}
            >
              {album.name}
            </NavLink>
          ) : (
            t('common.unknownAlbum')
          )}
        </div>
        <div className="song-year flex items-center justify-center text-center text-xs transition-none sm:hidden">
          {window.api.properties.isInDevelopment && appPreferences.showSongIdInsteadOfSongYear
            ? songId
            : (year ?? '----')}
        </div>
        <div className="song-duration flex w-full! items-center justify-between pr-4 pl-2 text-center transition-none sm:pr-1">
          <Button
            className="mt-1 mr-0! rounded-none! border-0! bg-transparent p-0! text-inherit! outline-offset-1 hover:bg-transparent focus-visible:outline! dark:bg-transparent dark:hover:bg-transparent"
            iconName={isButtonDisliked ? 'heart_broken' : 'favorite'}
            iconClassName={`${
              isButtonFavorite || isButtonDisliked
                ? 'material-icons-round'
                : 'material-icons-round-outlined'
            } leading-none! text-xl! font-light! md:hidden ${
              currentSongData.songId === songId || isAMultipleSelection
                ? 'text-font-color-black! dark:text-font-color-black!'
                : 'text-font-color-highlight! dark:text-dark-background-color-3!'
            }`}
            tooltipLabel={t(
              `song.${
                isButtonDisliked
                  ? 'dislikedThisSong'
                  : isButtonFavorite
                    ? 'likedThisSong'
                    : 'notLikedThisSong'
              }`
            )}
            clickHandler={handleReactionClick}
            onDoubleClick={handleReactionDoubleClick}
            onContextMenu={handleReactionContextMenu}
            onMouseEnter={handleReactionMouseEnter}
            onMouseLeave={handleReactionMouseLeave}
          />
          <span className="">
            {minutes ?? '--'}:{seconds ?? '--'}
          </span>
        </div>
      </div>
    </div>
  );
});

Song.displayName = 'Song';
export default Song;
