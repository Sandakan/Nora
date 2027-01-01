import { useUiPreferences } from '@renderer/hooks/useSettings';
import { store } from '@renderer/store/store';
import { useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { type FocusEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import DefaultSongCover from '../../assets/images/webp/song_cover_default.webp';
import useMouseActiveState from '../../hooks/useMouseActiveState';
import Img from '../Img';
import SeekBarSlider from '../SeekBarSlider';
import TitleBar from '../TitleBar/TitleBar';
import LyricsContainer from './containers/LyricsContainer';
import SongInfoContainer from './containers/SongInfoContainer';

const isArtistBackgroundsEnabled = false;
const TITLE_BAR_HIDE_DELAY_MS = 250;

const FullScreenPlayer = () => {
  const isCurrentSongPlaying = useSelector(store, (state) => state.player.isCurrentSongPlaying);
  const currentSongData = useSelector(store, (state) => state.currentSongData);
  const isOnBatteryPower = useSelector(store, (state) => state.isOnBatteryPower);
  const { preferences } = useUiPreferences();
  const navigate = useNavigate();

  const isReducedMotion =
    preferences.isReducedMotion || (isOnBatteryPower && preferences.removeAnimationsOnBatteryPower);
  const autoHidePlayerTitleBar = preferences.autoHidePlayerTitleBar ?? true;
  const useTrueFullScreen = preferences.useTrueFullScreenInFullScreenPlayer ?? true;

  const [isLyricsVisible, setIsLyricsVisible] = useState(false);
  const [isLyricsAvailable, setIsLyricsAvailable] = useState(false);
  const [songPos, setSongPos] = useState(0);
  const [isTitleBarHovered, setIsTitleBarHovered] = useState(false);
  const [isTitleBarFocused, setIsTitleBarFocused] = useState(false);

  const hideTitleBarTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isExitingRef = useRef(false);

  const isTitleBarVisible = !autoHidePlayerTitleBar || isTitleBarHovered || isTitleBarFocused;

  const clearHideTitleBarTimeout = useCallback(() => {
    if (hideTitleBarTimeoutRef.current) {
      clearTimeout(hideTitleBarTimeoutRef.current);
      hideTitleBarTimeoutRef.current = null;
    }
  }, []);

  const handleTitleBarMouseEnter = useCallback(() => {
    clearHideTitleBarTimeout();
    setIsTitleBarHovered(true);
  }, [clearHideTitleBarTimeout]);

  const handleTitleBarMouseLeave = useCallback(() => {
    clearHideTitleBarTimeout();
    hideTitleBarTimeoutRef.current = setTimeout(() => {
      setIsTitleBarHovered(false);
    }, TITLE_BAR_HIDE_DELAY_MS);
  }, [clearHideTitleBarTimeout]);

  const handleTitleBarFocus = useCallback(() => {
    setIsTitleBarFocused(true);
  }, []);

  const handleTitleBarBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsTitleBarFocused(false);
    }
  }, []);

  const exitFullScreenPlayer = useCallback(() => {
    if (isExitingRef.current) return;
    isExitingRef.current = true;
    void navigate({ to: '/main-player/home' });
  }, [navigate]);

  useEffect(() => {
    return () => clearHideTitleBarTimeout();
  }, [clearHideTitleBarTimeout]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      if (store.state.promptMenuData.isVisible) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      exitFullScreenPlayer();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [exitFullScreenPlayer]);

  useEffect(() => {
    if (!useTrueFullScreen) return undefined;

    const removeLeaveFullscreenListener = window.api.fullscreen.onLeaveFullscreen(() => {
      exitFullScreenPlayer();
    });

    return () => {
      removeLeaveFullscreenListener();
    };
  }, [useTrueFullScreen, exitFullScreenPlayer]);

  useEffect(() => {
    if (window.api.properties.platform !== 'darwin' || useTrueFullScreen) return;
    window.api.windowControls.setWindowButtonVisibility(isTitleBarVisible);
  }, [isTitleBarVisible, useTrueFullScreen]);

  useEffect(() => {
    if (window.api.properties.platform !== 'darwin') return undefined;
    return () => {
      window.api.windowControls.setWindowButtonVisibility(true);
    };
  }, []);

  const fullScreenPlayerContainerRef = useRef<HTMLDivElement>(null);
  const { isMouseActive } = useMouseActiveState(fullScreenPlayerContainerRef, {
    idleTimeout: 4000,
    range: 50,
    idleOnMouseOut: true
  });

  useEffect(() => {
    if (preferences.allowToPreventScreenSleeping && !preferences.removeAnimationsOnBatteryPower)
      window.api.appControls.stopScreenSleeping();
    else window.api.appControls.allowScreenSleeping();
    return () => window.api.appControls.allowScreenSleeping();
  }, [preferences.allowToPreventScreenSleeping, preferences.removeAnimationsOnBatteryPower]);

  const imgPath = useMemo(() => {
    const selectedArtist = currentSongData?.artists?.find(
      (artist) => !!artist.onlineArtworkPaths?.picture_xl
    );

    if (isArtistBackgroundsEnabled && selectedArtist)
      return selectedArtist.onlineArtworkPaths?.picture_xl;
    return currentSongData.artworkPath;
  }, [currentSongData?.artists, currentSongData?.artworkPath]);

  return (
    <div
      className={`full-screen-player dark bg-dark-background-color-1! relative ${!isCurrentSongPlaying && 'paused'} ${
        isReducedMotion ? 'reduced-motion' : ''
      } grid !h-screen w-full ${autoHidePlayerTitleBar ? 'grid-rows-[1fr]' : 'grid-rows-[auto_1fr]'} overflow-hidden`}
    >
      <div className="background-cover-img-container absolute top-0 left-0 h-full w-full">
        <Img
          src={imgPath}
          fallbackSrc={DefaultSongCover}
          loading="eager"
          alt="Song Cover"
          className={`h-full w-full object-cover shadow-lg blur-none brightness-[.25]! transition-[filter] delay-100 duration-200 ease-in-out ${isLyricsVisible ? 'blur-[2rem]!' : 'blur-[2rem]!'}`}
        />
        {/* <div className="absolute inset-0 h-full w-full bg-linear-to-r from-black/50 to-black/5"></div> */}
      </div>
      {autoHidePlayerTitleBar ? (
        <>
          {!isTitleBarVisible && (
            <div
              className="fullscreen-title-bar-hover-zone absolute top-0 right-0 left-0 z-50 h-3"
              onMouseEnter={handleTitleBarMouseEnter}
              aria-hidden="true"
            />
          )}
          <div
            className={`fullscreen-title-bar-overlay bg-dark-background-color-1/75 absolute top-0 right-0 left-0 z-40 backdrop-blur-md ${
              isReducedMotion
                ? 'transition-none'
                : 'transition-[transform,opacity] duration-200 ease-out'
            } ${
              isTitleBarVisible
                ? 'pointer-events-auto translate-y-0 opacity-100'
                : 'pointer-events-none -translate-y-full opacity-0'
            }`}
            onMouseEnter={handleTitleBarMouseEnter}
            onMouseLeave={handleTitleBarMouseLeave}
            onFocus={handleTitleBarFocus}
            onBlur={handleTitleBarBlur}
          >
            <TitleBar />
          </div>
        </>
      ) : (
        <TitleBar />
      )}
      <div
        className={`flex max-w-full flex-col justify-end ${isMouseActive && 'group/fullScreenPlayer'}`}
        ref={fullScreenPlayerContainerRef}
      >
        <LyricsContainer
          isLyricsVisible={isLyricsVisible}
          setIsLyricsAvailable={setIsLyricsAvailable}
        />
        <SongInfoContainer
          songPos={songPos}
          isLyricsVisible={isLyricsVisible}
          setIsLyricsVisible={setIsLyricsVisible}
          isLyricsAvailable={isLyricsAvailable}
          isMouseActive={isMouseActive}
        />
        <SeekBarSlider
          name="full-screen-player-seek-slider"
          id="fullScreenPlayerSeekSlider"
          sliderOpacity={0.25}
          onSeek={(currentPosition) => setSongPos(currentPosition)}
          className={`full-screen-player-seek-slider bg-background-color-3/25 before:bg-background-color-3 absolute h-fit w-full appearance-none outline-hidden outline-offset-1 transition-[width,height,transform] delay-200 ease-in-out group-hover/fullScreenPlayer:-translate-y-8 group-hover/fullScreenPlayer:scale-x-95 before:absolute before:top-1/2 before:left-0 before:h-1 before:w-[var(--seek-before-width)] before:max-w-full before:-translate-y-1/2 before:cursor-pointer before:rounded-3xl before:backdrop-blur-lg before:transition-[width,height,transform] before:delay-200 before:ease-in-out before:content-[''] hover:before:h-3 focus-visible:!outline ${
            isMouseActive && 'peer-hover/songInfoContainer:before:h-3'
          } ${!isCurrentSongPlaying && isLyricsVisible && '-translate-y-8! scale-x-95!'}`}
        />
      </div>
    </div>
  );
};

export default FullScreenPlayer;
