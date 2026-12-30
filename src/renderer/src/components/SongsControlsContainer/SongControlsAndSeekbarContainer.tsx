import { useSongReactionButton } from '@renderer/hooks/useSongReactionButton';
import { store } from '@renderer/store/store';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { useCallback, useContext, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { AppUpdateContext } from '../../contexts/AppUpdateContext';
import Button from '../Button';
import SeekBarContainer from './SeekBarContainer';

const SongControlsAndSeekbarContainer = () => {
  const songId = useSelector(store, (state) => state.currentSongData.songId);
  const reaction = useSelector(store, (state) => state.currentSongData.reaction);
  const isKnownSource = useSelector(store, (state) => state.currentSongData.isKnownSource);
  const isShuffling = useSelector(store, (state) => state.player.isShuffling);
  const isRepeating = useSelector(store, (state) => state.player.isRepeating);
  const isCurrentSongPlaying = useSelector(store, (state) => state.player.isCurrentSongPlaying);
  const isPlayerStalled = useSelector(store, (state) => state.player.isPlayerStalled);

  const {
    toggleQueueShuffle,
    setCurrentSongReaction,
    toggleRepeat,
    toggleSongPlayback,
    handleSkipForwardClick,
    showUpNextSongPopup,
    handleSkipBackwardClick
  } = useContext(AppUpdateContext);
  const { t } = useTranslation();
  const { history, navigate } = useRouter();
  const routerState = useRouterState();
  const canGoBack = history.length > 1;
  const isLyricsActive = routerState.location.pathname === '/main-player/lyrics';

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
    disabled: !isKnownSource,
    onCommitReaction: (nextReaction) => setCurrentSongReaction(nextReaction)
  });

  const isAFavorite = displayedReaction === 'liked';
  const isDisliked = displayedReaction === 'disliked';

  const reactionTooltipLabel = !isKnownSource
    ? t('player.likeDislikeDisabled')
    : isDisliked
      ? t('player.likeDislikeDisliked')
      : isAFavorite
        ? t('player.likeDislikeLiked')
        : t('player.likeDislike');

  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    };
  }, []);

  const handleLyricsClick = useCallback(() => {
    if (!isLyricsActive) {
      navigate({ to: '/main-player/lyrics' });
    } else if (canGoBack) {
      history.back();
    } else {
      navigate({ to: '/main-player/home' });
    }
  }, [isLyricsActive, canGoBack, history, navigate]);

  return (
    <div className="song-controls-and-seekbar-container flex flex-col items-center justify-center py-2">
      <div className="controls-container [&>div.active_span.icon]:text-font-color-highlight! dark:[&>div.active_span.icon]:text-dark-font-color-highlight! flex w-2/3 max-w-sm items-center justify-around px-2 lg:w-4/5 lg:p-0 [&>div.active_span.icon]:opacity-100">
        <Button
          className={`like-btn !mr-0 !rounded-none !border-0 bg-transparent !p-0 outline-offset-1 after:absolute after:h-1 after:w-1 after:translate-y-4 after:rounded-full after:opacity-0 after:transition-opacity hover:bg-transparent focus-visible:!outline dark:bg-transparent dark:hover:bg-transparent ${
            isDisliked
              ? 'after:bg-font-color-crimson dark:after:bg-font-color-crimson after:opacity-100'
              : isAFavorite
                ? 'active after:bg-font-color-highlight dark:after:bg-dark-font-color-highlight after:opacity-100'
                : 'after:bg-font-color-highlight dark:after:bg-dark-font-color-highlight'
          } ${!isKnownSource && 'cursor-none! brightness-50'}`}
          tooltipLabel={reactionTooltipLabel}
          iconName={isDisliked ? 'heart_broken' : 'favorite'}
          iconClassName={`${
            isAFavorite || isDisliked ? 'material-icons-round' : 'material-icons-round-outlined'
          } ${
            isDisliked
              ? 'text-font-color-crimson! dark:text-font-color-crimson! opacity-100!'
              : isAFavorite
                ? 'text-font-color-highlight! dark:text-dark-font-color-highlight! opacity-100!'
                : ''
          } icon cursor-pointer !text-2xl leading-none text-font-color-black opacity-60 transition-opacity hover:opacity-80 dark:text-font-color-white`}
          clickHandler={handleReactionClick}
          onDoubleClick={handleReactionDoubleClick}
          onContextMenu={handleReactionContextMenu}
          onMouseEnter={handleReactionMouseEnter}
          onMouseLeave={handleReactionMouseLeave}
        />

        <Button
          className={`shuffle-btn after:bg-font-color-highlight dark:after:bg-dark-font-color-highlight !m-0 flex items-center justify-center !rounded-none !border-0 bg-transparent !p-0 outline-offset-1 after:absolute after:h-1 after:w-1 after:translate-y-4 after:rounded-full after:opacity-0 after:transition-opacity hover:bg-transparent focus-visible:!outline dark:bg-transparent dark:hover:bg-transparent ${
            isShuffling && 'active after:opacity-100'
          }`}
          tooltipLabel={t('player.shuffle')}
          iconName="shuffle"
          iconClassName={`material-icons-round icon !text-2xl opacity-60 transition-opacity hover:opacity-80 ${
            isShuffling &&
            'text-font-color-highlight! dark:text-dark-font-color-highlight! opacity-100!'
          }`}
          clickHandler={toggleQueueShuffle}
        />

        <Button
          className="skip-back-btn m-0! rounded-none! border-0! bg-transparent p-0! outline-offset-1 hover:bg-transparent focus-visible:outline! dark:bg-transparent dark:hover:bg-transparent"
          tooltipLabel={t('player.prevSong')}
          iconName="skip_previous"
          iconClassName="material-icons-round text-2xl! opacity-60 transition-opacity hover:opacity-80"
          clickHandler={handleSkipBackwardClick}
        />

        <Button
          className={`play-pause-btn relative !m-0 !rounded-none !border-0 bg-transparent !p-0 outline-offset-1 hover:bg-transparent focus-visible:!outline dark:bg-transparent dark:hover:bg-transparent ${
            isPlayerStalled &&
            `after:animate-spin-ease after:border-t-font-color-black dark:after:border-t-font-color-white after:absolute after:h-5 after:w-5 after:rounded-full after:border-2 after:border-[transparent] after:content-['']`
          }`}
          tooltipLabel={t('player.playPause')}
          iconName={isCurrentSongPlaying ? 'pause_circle' : 'play_circle'}
          iconClassName={`material-icons-round !text-5xl opacity-80 transition-opacity hover:opacity-80 ${
            isPlayerStalled && 'opacity-10!'
          }`}
          clickHandler={() => !isPlayerStalled && toggleSongPlayback()}
        />

        <Button
          className="skip-forward-btn m-0! flex rounded-none! border-0! bg-transparent p-0! outline-offset-1 hover:bg-transparent focus-visible:outline! dark:bg-transparent dark:hover:bg-transparent"
          tooltipLabel={t('player.nextSong')}
          iconName="skip_next"
          iconClassName="material-icons-round text-2xl! opacity-60 transition-opacity hover:opacity-80"
          clickHandler={() => handleSkipForwardClick('USER_SKIP')}
          onMouseEnter={() => {
            if (hoverTimerRef.current === null) {
              hoverTimerRef.current = setTimeout(() => showUpNextSongPopup(), 1_000);
            }
          }}
          onMouseLeave={() => {
            if (hoverTimerRef.current !== null) {
              clearTimeout(hoverTimerRef.current);
              hoverTimerRef.current = null;
            }
          }}
        />

        <Button
          className={`repeat-btn after:bg-font-color-highlight dark:after:bg-dark-font-color-highlight !m-0 !rounded-none !border-0 bg-transparent !p-0 outline-offset-1 after:absolute after:h-1 after:w-1 after:translate-y-4 after:rounded-full after:opacity-0 after:transition-opacity hover:bg-transparent focus-visible:!outline dark:bg-transparent dark:hover:bg-transparent ${
            isRepeating !== 'false' && 'active after:opacity-100'
          }`}
          tooltipLabel={t('player.repeat')}
          iconName={isRepeating === 'false' || isRepeating === 'repeat' ? 'repeat' : 'repeat_one'}
          iconClassName={`material-icons-round !text-2xl opacity-60 transition-opacity hover:opacity-80 ${
            isRepeating !== 'false' &&
            'text-font-color-highlight! dark:text-dark-font-color-highlight! opacity-100!'
          }`}
          clickHandler={() => toggleRepeat()}
        />

        <Button
          className={`lyrics-btn after:bg-font-color-highlight dark:after:bg-dark-font-color-highlight !m-0 flex items-center justify-center !rounded-none !border-0 bg-transparent !p-0 outline-offset-1 after:absolute after:h-1 after:w-1 after:translate-y-4 after:rounded-full after:opacity-0 after:transition-opacity hover:bg-transparent focus-visible:!outline dark:bg-transparent dark:hover:bg-transparent ${
            isLyricsActive && 'active after:opacity-100'
          }`}
          tooltipLabel={t('player.lyrics')}
          iconName="notes"
          iconClassName={`material-icons-round !text-2xl opacity-60 transition-[color,_opacity] hover:opacity-80 ${
            isLyricsActive &&
            'text-font-color-highlight! dark:text-dark-font-color-highlight! opacity-100!'
          }`}
          clickHandler={handleLyricsClick}
        />
      </div>
      <SeekBarContainer />
    </div>
  );
};

export default SongControlsAndSeekbarContainer;
