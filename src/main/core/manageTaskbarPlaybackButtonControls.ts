import { BrowserWindow, nativeImage, nativeTheme } from 'electron';

import playDarkIconPath from '../../../resources/taskbar buttons/baseline_play_arrow_black_24dp.png?asset';
import playLightIconPath from '../../../resources/taskbar buttons/baseline_play_arrow_white_24dp.png?asset';
import skipForwardDarkIconPath from '../../../resources/taskbar buttons/baseline_skip_next_black_24dp.png?asset';
import skipForwardLightIconPath from '../../../resources/taskbar buttons/baseline_skip_next_white_24dp.png?asset';
import skipBackDarkIconPath from '../../../resources/taskbar buttons/baseline_skip_previous_black_24dp.png?asset';
import skipBackLightIconPath from '../../../resources/taskbar buttons/baseline_skip_previous_white_24dp.png?asset';
import pauseDarkIconPath from '../../../resources/taskbar buttons/outline_pause_black_24dp.png?asset';
import pauseLightIconPath from '../../../resources/taskbar buttons/outline_pause_white_24dp.png?asset';
import logger from '../logger';
import { playbackService } from '../playback';

const skipBackLightIcon = nativeImage.createFromPath(skipBackLightIconPath);
const playLightIcon = nativeImage.createFromPath(playLightIconPath);
const pauseLightIcon = nativeImage.createFromPath(pauseLightIconPath);
const skipForwardLightIcon = nativeImage.createFromPath(skipForwardLightIconPath);
const skipBackDarkIcon = nativeImage.createFromPath(skipBackDarkIconPath);
const playDarkIcon = nativeImage.createFromPath(playDarkIconPath);
const pauseDarkIcon = nativeImage.createFromPath(pauseDarkIconPath);
const skipForwardDarkIcon = nativeImage.createFromPath(skipForwardDarkIconPath);

const MAX_THUMBAR_RETRIES = 6;
const THUMBAR_RETRY_DELAY_MS = 200;

let retryTimer: ReturnType<typeof setTimeout> | null = null;
let latestSupported = true;
let latestIsPlaying = false;

const icons = [
  skipBackLightIcon,
  playLightIcon,
  pauseLightIcon,
  skipForwardLightIcon,
  skipBackDarkIcon,
  playDarkIcon,
  pauseDarkIcon,
  skipForwardDarkIcon
];

if (icons.some((icon) => icon.isEmpty())) {
  logger.warn('One or more taskbar thumbnail button icons failed to load.');
}

const applyThumbarButtons = (
  mainWindow: BrowserWindow,
  isPlaybackSupported: boolean,
  isPlaying: boolean,
  attempt = 0
) => {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    !mainWindow.isVisible() ||
    process.platform !== 'win32'
  ) {
    return;
  }

  const isDarkMode = nativeTheme.shouldUseDarkColors;
  const applied = mainWindow.setThumbarButtons([
    {
      tooltip: 'Skip Back',
      icon: isDarkMode ? skipBackLightIcon : skipBackDarkIcon,
      flags: isPlaybackSupported ? undefined : ['disabled'],
      click() {
        logger.verbose('Skip back button clicked');
        playbackService.skipBackward();
      }
    },
    {
      tooltip: isPlaying ? 'Pause' : 'Play',
      icon: isDarkMode
        ? isPlaying
          ? pauseLightIcon
          : playLightIcon
        : isPlaying
          ? pauseDarkIcon
          : playDarkIcon,
      flags: isPlaybackSupported ? undefined : ['disabled'],
      click: () => {
        logger.verbose('Play button clicked');
        void playbackService.togglePlayback();
      }
    },
    {
      tooltip: 'Skip forward',
      icon: isDarkMode ? skipForwardLightIcon : skipForwardDarkIcon,
      flags: isPlaybackSupported ? undefined : ['disabled'],
      click() {
        logger.verbose('Skip forward button clicked');
        void playbackService.skipForward('USER_SKIP');
      }
    }
  ]);

  logger.debug('Applied taskbar thumbnail buttons.', {
    applied,
    attempt,
    isVisible: mainWindow.isVisible(),
    isMinimized: mainWindow.isMinimized(),
    isDarkMode,
    isPlaybackSupported,
    isPlaying
  });

  if (!applied) {
    if (attempt < MAX_THUMBAR_RETRIES) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        applyThumbarButtons(mainWindow, latestSupported, latestIsPlaying, attempt + 1);
      }, THUMBAR_RETRY_DELAY_MS);
    } else {
      logger.warn('setThumbarButtons returned false after retries; taskbar controls unavailable.');
    }
  }
};

const manageTaskbarPlaybackButtonControls = (
  mainWindow: BrowserWindow,
  isPlaybackSupported = true,
  isPlaying = false
) => {
  latestSupported = isPlaybackSupported;
  latestIsPlaying = isPlaying;

  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  applyThumbarButtons(mainWindow, isPlaybackSupported, isPlaying, 0);
};

export default manageTaskbarPlaybackButtonControls;
