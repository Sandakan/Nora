import { useSongReactionButton } from '@renderer/hooks/useSongReactionButton';
/* eslint-disable jsx-a11y/no-static-element-interactions */
/* eslint-disable jsx-a11y/click-events-have-key-events */
import { lazy, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppUpdateContext } from '../../contexts/AppUpdateContext';
import Button from '../Button';
import Img from '../Img';
import MultipleSelectionCheckbox from '../MultipleSelectionCheckbox';
import SongArtist from './SongArtist';

const AddSongsToPlaylistsPrompt = lazy(() => import('./AddSongsToPlaylistsPrompt'));
const BlacklistSongConfrimPrompt = lazy(() => import('./BlacklistSongConfirmPrompt'));
const DeleteSongsFromSystemConfrimPrompt = lazy(
  () => import('./DeleteSongsFromSystemConfrimPrompt')
);

import { useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';

import DefaultSongCover from '../../assets/images/webp/song_cover_default.webp';
import { useQueueOperations } from '../../hooks/useQueueOperations';
import { useUiPreferences } from '../../hooks/useSettings';
import { store } from '../../store/store';
import NavLink from '../NavLink';

interface SongCardProp {
  index: number;
  songId: number;
  artworkPath: string;
  path: string;
  title: string;
  artists?: { name: string; artistId: number }[];
  album?: { name: string; albumId: number };
  palette?: NodeVibrantPalette;
  reaction: SongReaction;
  className?: string;
  isBlacklisted: boolean;
  selectAllHandler?: (_upToId?: number) => void;
}

const SongCard = (props: SongCardProp) => {
  const currentSongData = useSelector(store, (state) => state.currentSongData);
  const queue = useSelector(store, (state) => state.queue);
  const {
    preferences: { doNotShowBlacklistSongConfirm }
  } = useUiPreferences();
  const isCurrentSongPlaying = useSelector(store, (state) => state.player.isCurrentSongPlaying);
  const isMultipleSelectionEnabled = useSelector(
    store,
    (state) => state.multipleSelectionsData.isEnabled
  );
  const multipleSelectionsData = useSelector(store, (state) => state.multipleSelectionsData);

  const { addToNext, addToEnd } = useQueueOperations();

  const {
    playSong,
    updateContextMenuData,
    addNewNotifications,
    changePromptMenuData,
    setCurrentSongReaction,
    toggleMultipleSelections,
    updateMultipleSelections,
    createQueue
  } = useContext(AppUpdateContext);
  const { t } = useTranslation();
  const navigate = useNavigate();

  const {
    title,
    artworkPath,
    index,
    reaction: propReaction,
    path,
    songId,
    artists,
    album,
    className,
    isBlacklisted,
    palette,
    selectAllHandler
  } = props;

  const [songReaction, setSongReaction] = useState<SongReaction>(
    songId === currentSongData.songId ? currentSongData.reaction : propReaction
  );
  const isSongAFavorite = songReaction === 'liked';
  const isSongDisliked = songReaction === 'disliked';
  const [isSongPlaying, setIsSongPlaying] = useState(
    currentSongData ? currentSongData.songId === songId && isCurrentSongPlaying : false
  );
  useEffect(() => {
    setIsSongPlaying(() => {
      return currentSongData.songId === songId && isCurrentSongPlaying;
    });
  }, [currentSongData.songId, isCurrentSongPlaying, songId]);

  useEffect(() => {
    setSongReaction(() => {
      if (currentSongData?.songId === songId) return currentSongData.reaction;
      return propReaction;
    });
  }, [currentSongData?.songId, currentSongData?.reaction, songId, propReaction]);

  const [h, s, l] = useMemo(() => {
    const swatch = palette?.LightVibrant;
    if (swatch?.hsl) {
      const { hsl } = swatch;

      return [`${hsl[0] * 360}`, `${hsl[1] * 100}%`, `${hsl[2] * 100}%`];
    }
    return ['0', '0%', '0%'];
  }, [palette?.LightVibrant]);

  const background = `linear-gradient(to top,hsl(${h} ${s} ${l} / 0.35) 0%, hsl(${h} ${s} ${l} / 0.15) 40%), linear-gradient(to top,rgba(0,0,0,0.8)0%,rgba(0,0,0,0.1) 60%)`;

  const handlePlayBtnClick = useCallback(() => {
    playSong(songId);
  }, [playSong, songId]);

  const isAMultipleSelection = useMemo(() => {
    if (!multipleSelectionsData.isEnabled) return false;
    if (multipleSelectionsData.selectionType !== 'songs') return false;
    if (multipleSelectionsData.multipleSelections.length <= 0) return false;
    if (multipleSelectionsData.multipleSelections.some((selectionId) => selectionId === songId))
      return true;
    return false;
  }, [multipleSelectionsData, songId]);

  const contextMenuItemData =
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
          artworkPath
        };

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
          setSongReaction(nextReactionForSong);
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
    reaction: songReaction,
    onCommitReaction: (nextReaction) => applySongReaction([songId], nextReaction)
  });

  const isButtonFavorite = displayedReaction === 'liked';
  const isButtonDisliked = displayedReaction === 'disliked';

  const contextMenuItems: ContextMenuItem[] = useMemo(() => {
    const isMultipleSelectionsEnabled =
      multipleSelectionsData.selectionType === 'songs' &&
      multipleSelectionsData.multipleSelections.length !== 1 &&
      isAMultipleSelection;

    const { multipleSelections: songIds } = multipleSelectionsData;

    const items: ContextMenuItem[] = [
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
                icon: <Img src={artworkPath} loading="lazy" alt="Song Artwork" />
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
                icon: <Img src={artworkPath} loading="lazy" alt="Song Artwork" />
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
          : t(`song.${isSongAFavorite ? 'unlikeSong' : 'likeSong'}`),
        iconName: 'favorite',
        iconClassName: isMultipleSelectionsEnabled
          ? 'material-icons-round-outlined mr-4 text-xl'
          : isSongAFavorite
            ? 'material-icons-round mr-4 text-xl'
            : 'material-icons-round-outlined mr-4 text-xl',
        handlerFunction: () => {
          applySongReaction(
            isMultipleSelectionsEnabled ? [...songIds] : [songId],
            isMultipleSelectionsEnabled ? undefined : isSongAFavorite ? 'neutral' : 'liked'
          );
          toggleMultipleSelections(false);
        }
      },
      {
        label: isMultipleSelectionsEnabled
          ? t('song.toggleDislikeSongs')
          : t(`song.${isSongDisliked ? 'undislikeSong' : 'dislikeSong'}`),
        iconName: 'heart_broken',
        iconClassName: isMultipleSelectionsEnabled
          ? 'material-icons-round-outlined mr-4 text-xl'
          : isSongDisliked
            ? 'material-icons-round mr-4 text-xl'
            : 'material-icons-round-outlined mr-4 text-xl',
        handlerFunction: () => {
          applySongReaction(
            isMultipleSelectionsEnabled ? [...songIds] : [songId],
            isMultipleSelectionsEnabled ? 'disliked' : isSongDisliked ? 'neutral' : 'disliked'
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
            return updateMultipleSelections(
              songId,
              'songs',
              isAMultipleSelection ? 'remove' : 'add'
            );
          }
          return toggleMultipleSelections(!isAMultipleSelection, 'songs', [songId]);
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
        handlerFunction: () =>
          navigate({ to: '/main-player/songs/$songId', params: { songId: String(songId) } }),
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
          else if (doNotShowBlacklistSongConfirm)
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
    return items;
  }, [
    multipleSelectionsData,
    isAMultipleSelection,
    t,
    isSongAFavorite,
    isSongDisliked,
    applySongReaction,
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
    artworkPath,
    changePromptMenuData,
    isMultipleSelectionEnabled,
    updateMultipleSelections,
    navigate,
    path,
    doNotShowBlacklistSongConfirm
  ]);

  const songArtistComponents = useMemo(() => {
    if (Array.isArray(artists) && artists.length > 0) {
      return artists
        .map((artist, i) => {
          const arr = [
            <SongArtist
              key={artist.artistId}
              artistId={artist.artistId}
              name={artist.name}
              className="text-font-color-white/80! dark:text-font-color-white/80!"
            />
          ];

          if ((artists?.length ?? 1) - 1 !== i)
            arr.push(
              <span className="mr-1" key={`${artists[i].name}=>${artists[i + 1].name}`}>
                ,
              </span>
            );

          return arr;
        })
        .flat();
    }
    return <span className="text-xs font-normal">{t('common.unknownArtist')}</span>;
  }, [artists, t]);

  return (
    <div
      style={{
        animationDelay: `${50 * (index + 1)}ms`
      }}
      className={`song song-card appear-from-bottom ${songId} ${
        currentSongData.songId === songId && 'current-song'
      } ${
        isSongPlaying && 'playing'
      } group/songCard relative mr-2 mb-2 aspect-2/1 max-w-[24rem] min-w-[15rem] overflow-hidden rounded-2xl border-[transparent] shadow-xl transition-[border-color] ease-in-out ${
        className || ''
      } ${
        isMultipleSelectionEnabled && multipleSelectionsData.selectionType === 'songs' && 'border-4'
      } ${
        isAMultipleSelection &&
        'border-font-color-highlight! dark:border-dark-font-color-highlight!'
      }`}
      data-song-id={songId}
      onDoubleClick={handlePlayBtnClick}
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
      title={isBlacklisted ? `'${title}' is blacklisted.` : undefined}
    >
      <div className="h-full w-full">
        <Img
          src={artworkPath}
          loading="eager"
          alt="Song cover"
          className={`h-full w-full object-cover object-center transition-[filter] group-focus-within/songCard:brightness-90 group-hover/songCard:brightness-90 dark:brightness-90 ${
            isBlacklisted && 'brightness-50! dark:brightness-[.40]!'
          }`}
          enableImgFadeIns={!isMultipleSelectionEnabled}
        />
      </div>
      <div
        className="song-info-and-controls-container absolute top-0 flex h-full w-full flex-col justify-between px-4 py-4"
        data-song-id={songId}
        style={{ background }}
      >
        <div className="song-states-container flex items-center justify-between">
          <div className="state-info flex">
            {typeof queue.position === 'number' &&
              Array.isArray(queue.songIds) &&
              queue.songIds.length > 0 &&
              queue?.songIds?.at(queue.position + 1) === songId && (
                <span className="text-font-color-white! mr-2 font-semibold uppercase opacity-50 transition-opacity group-hover/songCard:opacity-90 last:mr-0">
                  {t('song.playingNext')}
                </span>
              )}
            {currentSongData.songId === songId && (
              <span className="text-font-color-white! mr-2 font-semibold uppercase opacity-50 transition-opacity group-hover/songCard:opacity-90 last:mr-0">
                {t('song.playingNow')}
              </span>
            )}
            {isBlacklisted &&
              !(
                typeof queue.position === 'number' &&
                Array.isArray(queue.songIds) &&
                queue.songIds.length > 0 &&
                queue?.songIds?.at(queue.position + 1) === songId &&
                currentSongData.songId === songId
              ) && (
                <span className="text-font-color-white! mr-2 font-semibold uppercase opacity-50 transition-opacity group-hover/songCard:opacity-90 last:mr-0">
                  {t('song.blacklisted')}
                </span>
              )}
          </div>
          <div className="state-icons flex">
            <Button
              className="order-2 m-0! rounded-none! border-0! bg-transparent p-1! text-inherit! opacity-50 outline-offset-1 transition-opacity group-focus-within/songCard:opacity-100 group-hover/songCard:opacity-100 hover:bg-transparent focus-visible:outline! dark:bg-transparent dark:hover:bg-transparent"
              iconName={isButtonDisliked ? 'heart_broken' : 'favorite'}
              iconClassName={`${
                isButtonFavorite || isButtonDisliked
                  ? 'material-icons-round'
                  : 'material-icons-round-outlined'
              } !text-2xl !text-font-color-white !leading-none`}
              tooltipLabel={
                isButtonDisliked
                  ? t('song.dislikedThisSong')
                  : isButtonFavorite
                    ? t('song.likedThisSong')
                    : t('song.notLikedThisSong')
              }
              clickHandler={handleReactionClick}
              onDoubleClick={handleReactionDoubleClick}
              onContextMenu={handleReactionContextMenu}
              onMouseEnter={handleReactionMouseEnter}
              onMouseLeave={handleReactionMouseLeave}
            />
          </div>
        </div>
        <div className="song-info-and-play-btn-container flex w-full items-center justify-between">
          <div className="song-info-container text-font-color-white dark:text-font-color-white max-w-[75%]">
            <NavLink
              to="/main-player/songs/$songId"
              params={{ songId: String(songId) }}
              preload={isMultipleSelectionEnabled ? false : undefined}
              className={`song-title cursor-pointer overflow-hidden text-xl font-normal text-ellipsis whitespace-nowrap outline-offset-1 transition-none hover:underline focus-visible:outline!`}
              title={title}
              tabIndex={0}
              disabled={isMultipleSelectionEnabled}
            >
              {title}
            </NavLink>
            <div
              className="song-artists w-full max-w-full truncate text-sm transition-none"
              title={artists ? artists.map((x) => x.name).join(', ') : t('common.unknownArtist')}
              data-song-id={songId}
            >
              {songArtistComponents}
            </div>
          </div>
          <div className="play-btn-and-multiple-selection-checkbox-container">
            {isMultipleSelectionEnabled ? (
              multipleSelectionsData.selectionType === 'songs' && (
                <MultipleSelectionCheckbox id={songId} selectionType="songs" className="mr-1!" />
              )
            ) : (
              <Button
                className={`!m-0 !rounded-none !border-0 bg-transparent !p-0 opacity-60 outline-offset-1 transition-opacity hover:bg-transparent focus-visible:!outline dark:bg-transparent dark:hover:bg-transparent ${
                  currentSongData.songId === songId && 'opacity-100!'
                } group-focus-within/songCard:opacity-100 group-hover/songCard:opacity-100`}
                iconName={isSongPlaying ? 'pause_circle' : 'play_circle'}
                iconClassName="text-4xl! leading-none! text-font-color-white transition-opacity"
                clickHandler={(e) => {
                  e.stopPropagation();
                  handlePlayBtnClick();
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SongCard;
