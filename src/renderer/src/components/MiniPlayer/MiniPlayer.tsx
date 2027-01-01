import { useUiPreferences } from '@renderer/hooks/useSettings';
import { useSongReactionButton } from '@renderer/hooks/useSongReactionButton';
import { store } from '@renderer/store/store';
import { useSelector } from '@tanstack/react-store';
import { type FocusEvent, useCallback, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import DefaultSongCover from '../../assets/images/webp/song_cover_default.webp';
import { AppUpdateContext } from '../../contexts/AppUpdateContext';
import Button from '../Button';
import Img from '../Img';
import SeekBarSlider from '../SeekBarSlider';
import UpNextSongPopup from '../SongsControlsContainer/UpNextSongPopup';
import VolumeSlider from '../VolumeSlider';
import LyricsContainer from './containers/LyricsContainer';
import TitleBarContainer from './containers/TitleBarContainer';

type MiniPlayerProps = {
  className?: string;
};

export default function MiniPlayer(props: MiniPlayerProps) {
  const isCurrentSongPlaying = useSelector(store, (state) => state.player.isCurrentSongPlaying);
  const reaction = useSelector(store, (state) => state.currentSongData.reaction);
  const currentSongData = useSelector(store, (state) => state.currentSongData);
  const isMuted = useSelector(store, (state) => state.player.volume.isMuted);
  const { preferences } = useUiPreferences();
  const autoHidePlayerTitleBar = preferences?.autoHidePlayerTitleBar ?? true;

  const {
    toggleSongPlayback,
    updatePlayerType,
    handleSkipBackwardClick,
    handleSkipForwardClick,
    setCurrentSongReaction,
    toggleMutedState
  } = useContext(AppUpdateContext);

  const { className } = props;

  const { t } = useTranslation();

  const {
    displayedReaction,
    handleClick: handleReactionClick,
    handleDoubleClick: handleReactionDoubleClick,
    handleContextMenu: handleReactionContextMenu,
    handleMouseEnter: handleReactionMouseEnter,
    handleMouseLeave: handleReactionMouseLeave
  } = useSongReactionButton({
    songId: currentSongData.songId,
    reaction,
    disabled: !currentSongData.isKnownSource,
    onCommitReaction: (nextReaction) => setCurrentSongReaction(nextReaction)
  });

  const isAFavorite = displayedReaction === 'liked';
  const isDisliked = displayedReaction === 'disliked';

  const reactionTooltipLabel = !currentSongData.isKnownSource
    ? t('player.likeDislikeDisabled')
    : isDisliked
      ? t('player.likeDislikeDisliked')
      : isAFavorite
        ? t('player.likeDislikeLiked')
        : t('player.likeDislike');

  const [isNextSongPopupVisible, setIsNextSongPopupVisible] = useState(false);
  const [isLyricsVisible, setIsLyricsVisible] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocusWithin, setIsFocusWithin] = useState(false);

  const shouldShowTitleBar =
    !autoHidePlayerTitleBar || !isCurrentSongPlaying || isHovered || isFocusWithin;

  useEffect(() => {
    if (window.api.properties.platform !== 'darwin') return;
    window.api.windowControls.setWindowButtonVisibility(shouldShowTitleBar);
  }, [shouldShowTitleBar]);

  useEffect(() => {
    if (window.api.properties.platform !== 'darwin') return undefined;
    return () => {
      window.api.windowControls.setWindowButtonVisibility(true);
    };
  }, []);

  const handleMouseEnter = useCallback(() => setIsHovered(true), []);
  const handleMouseLeave = useCallback(() => setIsHovered(false), []);
  const handleFocus = useCallback(() => setIsFocusWithin(true), []);
  const handleBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsFocusWithin(false);
    }
  }, []);

  const manageKeyboardShortcuts = useCallback(
    (e: KeyboardEvent) => {
      if (e.ctrlKey) {
        if (e.key === 'l') setIsLyricsVisible((prevState) => !prevState);
        if (e.key === 'n') updatePlayerType('normal');
      }
    },
    [updatePlayerType]
  );

  useEffect(() => {
    window.addEventListener('keydown', manageKeyboardShortcuts);
    return () => {
      window.removeEventListener('keydown', manageKeyboardShortcuts);
    };
  }, [manageKeyboardShortcuts]);

  const handleSkipForwardClickWithParams = useCallback(
    () => handleSkipForwardClick('USER_SKIP'),
    [handleSkipForwardClick]
  );

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className={`mini-player dark group bg-dark-background-color-1! dark:bg-dark-background-color-1! h-full overflow-hidden transition-none! delay-100 select-none ${
        !isCurrentSongPlaying && 'paused'
      } ${
        preferences?.isReducedMotion ? 'reduced-motion' : ''
      } [&:focus-within>.container>.song-controls-container]:visible [&:focus-within>.container>.song-controls-container]:opacity-100 [&:focus-within>.container>.song-controls-container>button]:translate-x-0 [&:focus-within>.container>.song-controls-container>button]:scale-100 [&:hover>.container>.song-controls-container]:visible [&:hover>.container>.song-controls-container]:opacity-100 [&:hover>.container>.song-controls-container>button]:translate-x-0 [&:hover>.container>.song-controls-container>button]:scale-100 ${className}`}
    >
      <div className="background-cover-img-container h-full overflow-hidden">
        <Img
          src={currentSongData.artworkPath}
          fallbackSrc={DefaultSongCover}
          loading="eager"
          alt="Song Cover"
          className={`h-full w-full object-cover transition-[filter] delay-100 duration-200 ease-in-out group-focus-within:blur-[2px] group-focus-within:brightness-75 group-hover:blur-[2px] group-hover:brightness-75 group-focus:blur-xs group-focus:brightness-75 ${
            isLyricsVisible ? 'blur-lg! brightness-[.25]!' : ''
          } ${!isCurrentSongPlaying ? 'blur-lg brightness-75' : 'blur-0 brightness-100'}`}
        />
      </div>
      <LyricsContainer isLyricsVisible={isLyricsVisible} />
      <div
        className={`absolute top-0 container flex h-full flex-col items-center justify-between overflow-hidden ${
          !isLyricsVisible &&
          'bg-[linear-gradient(180deg,rgba(2,0,36,0)_0%,rgba(33,34,38,0.9)_90%)]'
        }`}
      >
        <TitleBarContainer isLyricsVisible={isLyricsVisible} />
        <div
          className={`song-controls-container absolute top-[45%] left-1/2 flex h-fit -translate-x-1/2 -translate-y-1/2 items-center justify-center bg-transparent! shadow-none transition-[visibility,opacity] delay-50 dark:bg-transparent! ${
            !isCurrentSongPlaying ? 'visible opacity-100' : 'invisible opacity-0'
          }`}
        >
          <Button
            className={`favorite-btn text-font-color-white dark:text-font-color-white !bg-transparent! dark:!bg-transparent! m-0! h-fit -translate-x-4 cursor-pointer rounded-none! border-0! p-0! outline-offset-1 transition-transform after:absolute after:h-1 after:w-1 after:translate-y-4 after:rounded-full after:opacity-0 after:transition-opacity focus-visible:outline! ${
              isDisliked
                ? 'after:bg-font-color-crimson dark:after:bg-font-color-crimson after:opacity-100'
                : isAFavorite
                  ? 'after:bg-font-color-highlight dark:after:bg-dark-font-color-highlight after:opacity-100'
                  : 'after:bg-font-color-highlight dark:after:bg-dark-font-color-highlight'
            }`}
            iconClassName={`text-xl! ${
              isAFavorite || isDisliked ? 'material-icons-round' : 'material-icons-round-outlined'
            } ${
              isDisliked
                ? 'text-font-color-crimson!'
                : isAFavorite
                  ? 'text-dark-background-color-3!'
                  : ''
            }`}
            isDisabled={!currentSongData.isKnownSource}
            tooltipLabel={reactionTooltipLabel}
            clickHandler={handleReactionClick}
            onDoubleClick={handleReactionDoubleClick}
            onContextMenu={handleReactionContextMenu}
            onMouseEnter={handleReactionMouseEnter}
            onMouseLeave={handleReactionMouseLeave}
            iconName={isDisliked ? 'heart_broken' : 'favorite'}
            removeFocusOnClick
          />
          <Button
            className="skip-backward-btn text-font-color-white dark:text-font-color-white mr-0! ml-4 h-fit -translate-x-4 cursor-pointer rounded-none! border-0! bg-transparent! p-0! outline-offset-1 transition-transform focus-visible:outline! dark:bg-transparent!"
            tooltipLabel={t('player.prevSong')}
            iconClassName="text-3xl!"
            clickHandler={handleSkipBackwardClick}
            iconName="skip_previous"
            removeFocusOnClick
          />
          <Button
            className="play-pause-btn text-font-color-white dark:text-font-color-white mx-2! h-fit scale-90 cursor-pointer rounded-none! border-0! bg-transparent! p-0! text-6xl outline-offset-1 transition-transform focus-visible:outline! dark:bg-transparent!"
            tooltipLabel={t('player.playPause')}
            iconClassName="text-5xl!"
            clickHandler={() => toggleSongPlayback()}
            iconName={isCurrentSongPlaying ? 'pause_circle' : 'play_circle'}
            removeFocusOnClick
          />
          <Button
            className="skip-backward-btn text-font-color-white dark:text-font-color-white mr-4! h-fit translate-x-4 cursor-pointer rounded-none! border-0! bg-transparent! p-0! outline-offset-1 transition-transform focus-visible:outline! dark:bg-transparent!"
            tooltipLabel={t('player.nextSong')}
            iconClassName="text-3xl!"
            clickHandler={handleSkipForwardClickWithParams}
            iconName="skip_next"
            removeFocusOnClick
          />
          <Button
            className={`lyrics-btn text-font-color-white after:bg-font-color-highlight dark:text-font-color-white dark:after:bg-dark-font-color-highlight m-0! h-fit translate-x-4 cursor-pointer rounded-none! border-0! bg-transparent! p-0! outline-offset-1 transition-transform after:absolute after:h-1 after:w-1 after:translate-y-4 after:rounded-full after:opacity-0 after:transition-opacity focus-visible:outline! dark:bg-transparent! ${
              isLyricsVisible && 'text-dark-background-color-3! after:opacity-100'
            }`}
            iconClassName="text-xl!"
            clickHandler={() => setIsLyricsVisible((prevState) => !prevState)}
            iconName="notes"
            tooltipLabel={t('player.lyrics')}
            removeFocusOnClick
          />
        </div>
        <div
          className={`song-info-container group/info text-font-color-white flex h-1/2 w-full flex-col items-center justify-center px-4 text-center transition-[visibility,opacity] ${
            isLyricsVisible
              ? 'invisible opacity-0 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100'
              : ''
          } ${!isCurrentSongPlaying ? 'visible! opacity-100!' : ''}`}
        >
          <div className="text-font-color-highlight relative flex w-full flex-col items-center justify-center transition-[filter,opacity] delay-200 group-focus-within/info:pointer-events-none group-focus-within/info:opacity-50 group-focus-within/info:blur-xs group-focus-within/info:delay-0 group-hover/info:pointer-events-none group-hover/info:opacity-50 group-hover/info:blur-xs">
            <div
              className="song-title max-w-full overflow-hidden text-xl font-medium text-ellipsis whitespace-nowrap"
              title={currentSongData.title}
            >
              {currentSongData.title}
            </div>
            {!isNextSongPopupVisible && (
              <div
                className="song-artists appear-from-bottom text-font-color-white/80 text-xs"
                title={currentSongData.artists?.map((artist) => artist.name).join(', ')}
              >
                {currentSongData.songId && Array.isArray(currentSongData.artists)
                  ? currentSongData.artists?.length > 0
                    ? currentSongData.artists.map((artist) => artist.name).join(', ')
                    : t('common.unknownArtist')
                  : ''}
              </div>
            )}
            <UpNextSongPopup
              isSemiTransparent
              onPopupAppears={(isVisible) => setIsNextSongPopupVisible(isVisible)}
            />
          </div>
          <div className="pointer-events-none absolute flex items-center opacity-0 transition-opacity delay-200 group-focus-within/info:pointer-events-auto group-focus-within/info:opacity-100 group-focus-within/info:delay-0 group-hover/info:pointer-events-auto group-hover/info:opacity-100">
            <Button
              className={`volume-btn after:bg-font-color-highlight dark:after:bg-dark-font-color-highlight mr-2! rounded-none! border-0! p-0! outline-offset-1 after:absolute after:h-1 after:w-1 after:translate-y-4 after:rounded-full after:opacity-0 after:transition-opacity focus-visible:outline! ${
                isMuted && 'after:opacity-100'
              }`}
              tooltipLabel={t('player.muteUnmute')}
              iconName={isMuted ? 'volume_off' : 'volume_up'}
              iconClassName={`material-icons-round text-xl text-font-color-black opacity-60 transition-opacity hover:opacity-80 dark:text-font-color-white ${
                isMuted &&
                'text-font-color-highlight! opacity-100! dark:text-dark-font-color-highlight!'
              }`}
              clickHandler={() => toggleMutedState(!isMuted)}
              removeFocusOnClick
            />
            <VolumeSlider
              name="mini-player-volume-slider"
              id="volumeSlider"
              className="before:bg-font-color-black/50 hover:before:bg-font-color-highlight dark:before:bg-font-color-white/50 dark:hover:before:bg-dark-font-color-highlight relative float-left m-0 h-6 w-full appearance-none bg-transparent! p-0 outline-hidden outline-offset-1 before:absolute before:top-1/2 before:left-0 before:h-1 before:w-(--volume-before-width) before:-translate-y-1/2 before:cursor-pointer before:rounded-3xl before:transition-[width,background] before:content-[''] focus-visible:outline!"
            />
          </div>
        </div>
        <SeekBarSlider
          name="mini-player-seek-slider"
          id="miniPlayerSeekSlider"
          className="seek-slider bg-background-color-3/25 before:bg-background-color-3 absolute bottom-0 float-left m-0 h-fit w-full appearance-none p-0 outline-hidden outline-offset-1 backdrop-blur-xs transition-[width,height,transform] ease-in-out group-focus-within:-translate-y-3 group-focus-within:scale-x-95 group-hover:-translate-y-3 group-hover:scale-x-95 before:absolute before:top-1/2 before:left-0 before:h-1 before:w-(--seek-before-width) before:-translate-y-1/2 before:cursor-pointer before:rounded-3xl before:transition-[width,height,transform] before:ease-in-out before:content-[''] group-focus-within:before:h-3 group-hover:before:h-3 focus-visible:outline!"
        />
      </div>
    </div>
  );
}
