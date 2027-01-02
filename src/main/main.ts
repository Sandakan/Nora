import { getSongById } from '@main/db/queries/songs';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  shell,
  protocol,
  crashReporter,
  nativeTheme,
  Tray,
  Menu,
  nativeImage,
  powerMonitor,
  net,
  powerSaveBlocker,
  screen,
  session as electronSession,
  type OpenDialogOptions,
  type SaveDialogOptions
} from 'electron';
import sharp from 'sharp';

import { appPreferences } from '../../package.json';
import noraAppIcon from '../../resources/logo_light_mode.png?asset';
import audioEngine, { clearSmtcCoversFolder } from './core/audioEngine';
import changeAppTheme from './core/changeAppTheme';
import checkForStartUpSongs from './core/checkForStartUpSongs';
import manageTaskbarPlaybackButtonControls from './core/manageTaskbarPlaybackButtonControls';
// import { fileURLToPath, pathToFileURL } from 'url';
import { createDatabaseBackup, pruneCorruptedDatabaseArchives } from './db/backup';
import { closeDatabaseInstance, DB_PATH, getPGliteInstance, isDatabaseInitialized } from './db/db';
import { getUserSettings, saveUserSettings } from './db/queries/settings';
import { closeAllAbortControllers, saveAbortController } from './fs/controlAbortControllers';
import { startWatchingAllRoots, stopAllFolderWatchers } from './fs/folderWatcherManager';
import { reconcileLibraryFolders } from './fs/reconcileLibraryFolders';
import { handleFileProtocol } from './handleFileProtocol';
import { initializeIPC } from './ipc';
import logger, { toggleVerboseLogs } from './logger';
import { cleanupStaleArtworkTempFiles, clearTempArtworkFolder } from './other/artworks';
import { clearDiscordRpcActivity } from './other/discordRPC';
import { flushListenBrainzQueue } from './other/listenBrainz/flushQueue';
import { playbackService } from './playback';
import {
  startBackgroundFeatureIndexer,
  stopBackgroundFeatureIndexer
} from './recommendations/featureIndexer';
import resetAppData from './resetAppData';
import { savePendingSongLyrics } from './saveLyricsToSong';
import checkForUpdates from './update';
import { savePendingMetadataUpdates } from './updateSong/updateSongId3Tags';
import logMemoryCheckpoint from './utils/memoryProfiler';
import { resolvePreloadPath, resolveRendererHtmlPath } from './utils/resolveAppPaths';
import {
  formatStartupTimingSummary,
  getStartupTimingSummary,
  recordStartupPhase
} from './utils/startupProfiler';
import { setWorkerCountProvider, shutdownWorkerPool } from './workers/songParseWorkerPool';

sharp.cache({ memory: 25, files: 0, items: 50 });
sharp.concurrency(1);
logMemoryCheckpoint('main-module-init');

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception in main process:', { error }, error);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection in main process:', { reason });
});

// / / / / / / / CONSTANTS / / / / / / / / /
const DEFAULT_APP_PROTOCOL = 'nora';

const MAIN_WINDOW_MIN_SIZE_X = 700;
const MAIN_WINDOW_MIN_SIZE_Y = 500;
const MAIN_WINDOW_MAX_SIZE_X = 10000;
const MAIN_WINDOW_MAX_SIZE_Y = 5000;
const MAIN_WINDOW_ASPECT_RATIO = 0;

const MAIN_WINDOW_DEFAULT_SIZE_X = 1280;
const MAIN_WINDOW_DEFAULT_SIZE_Y = 720;
const MAIN_WINDOW_DEFAULT_ZOOM_FACTOR = 0.8;
const MAIN_WINDOW_MIN_ZOOM_FACTOR = 0.5;
const MAIN_WINDOW_MAX_ZOOM_FACTOR = 3;

const MINI_PLAYER_MIN_SIZE_X = 270;
const MINI_PLAYER_MIN_SIZE_Y = 200;
const MINI_PLAYER_MAX_SIZE_X = 510;
const MINI_PLAYER_MAX_SIZE_Y = 300;
const MINI_PLAYER_ASPECT_RATIO = 17 / 10;
const abortController = new AbortController();
const DEFAULT_OPEN_DIALOG_OPTIONS: OpenDialogOptions = {
  title: 'Select a Music Folder',
  buttonLabel: 'Add folder',
  filters: [
    {
      name: 'Audio Files',
      extensions: appPreferences.supportedMusicExtensions
    }
  ],
  properties: ['openDirectory', 'multiSelections']
};
const DEFAULT_SAVE_DIALOG_OPTIONS: SaveDialogOptions = {
  title: 'Select the destination to Save',
  buttonLabel: 'Save',
  properties: ['createDirectory', 'showOverwriteConfirmation']
};

// / / / / / / VARIABLES / / / / / / /
export let mainWindow: BrowserWindow;
let tray: Tray;
let trayContextMenu: Electron.Menu;
let playerType: PlayerTypes = 'normal';
let wasMaximizedBeforeFullScreen = false;
let pendingLeaveFullScreenRestore: (() => void) | null = null;
// let isConnectedToInternet = false;
let isAudioPlaying = false;
let isOnBatteryPower = false;
let currentSongPath: string;
let powerSaveBlockerId: number | null;
let currentWindowZoomFactor = MAIN_WINDOW_DEFAULT_ZOOM_FACTOR;

// / / / / / / INITIALIZATION / / / / / / /

// Single-instance lock and dev userData isolation are handled in src/main/index.ts before importing this module.
app.on('second-instance', handleSecondInstances);

export const IS_DEVELOPMENT = !app.isPackaged || process.env.NODE_ENV === 'development';

const appIcon = nativeImage
  .createFromPath(noraAppIcon)
  .resize(process.platform === 'darwin' ? { width: 15, height: 15 } : { width: 50, height: 50 });

// dotenv.config({ debug: true });
saveAbortController('main', abortController);

// Sentry.init({
//   dsn: import.meta.env.MAIN_VITE_SENTRY_DSN,
// });
// ? / / / / / / / / / / / / / / / / / / / / / / /
// debug();

function launchExtensionBackgroundWorkers(session = electronSession.defaultSession) {
  return Promise.all(
    session.extensions.getAllExtensions().map(async (extension) => {
      const manifest = extension.manifest;
      if (manifest.manifest_version === 3 && manifest?.background?.service_worker) {
        try {
          await session.serviceWorkers.startWorkerForScope(extension.url);
        } catch (err) {
          logger.debug(`Skipped starting service worker for extension ${extension.name}`, {
            error: err instanceof Error ? err.message : String(err)
          });
        }
      }
    })
  );
}

const installExtensions = async () => {
  try {
    const forceDownload = !!process.env.UPGRADE_EXTENSIONS;

    const devtoolsInstaller = await import('electron-devtools-installer');
    const cjsDefault = devtoolsInstaller.default as unknown as {
      default?: typeof devtoolsInstaller.installExtension;
      installExtension?: typeof devtoolsInstaller.installExtension;
      REACT_DEVELOPER_TOOLS?: typeof devtoolsInstaller.REACT_DEVELOPER_TOOLS;
    };
    const installExtension =
      typeof devtoolsInstaller.installExtension === 'function'
        ? devtoolsInstaller.installExtension
        : typeof devtoolsInstaller.default === 'function'
          ? devtoolsInstaller.default
          : (cjsDefault?.installExtension ?? cjsDefault?.default);
    const reactDevTools =
      devtoolsInstaller.REACT_DEVELOPER_TOOLS ?? cjsDefault?.REACT_DEVELOPER_TOOLS;

    if (typeof installExtension !== 'function' || !reactDevTools) {
      throw new Error('electron-devtools-installer did not expose installExtension');
    }

    const ext = await installExtension(reactDevTools, {
      loadExtensionOptions: { allowFileAccess: true },
      forceDownload
    });
    logger.debug(`Added Extension: ${ext.name}`);
    await launchExtensionBackgroundWorkers();
  } catch (error) {
    logger.error(`Failed to install extensions to devtools`, { error });
  }
};

export const getBackgroundColor = async () => {
  const { isDarkMode } = await getUserSettings();

  if (isDarkMode) return '#212226';
  return '#FFFFFF';
};

const normalizeZoomFactor = (zoomFactor?: number | null) => {
  if (typeof zoomFactor !== 'number' || !Number.isFinite(zoomFactor)) {
    return MAIN_WINDOW_DEFAULT_ZOOM_FACTOR;
  }

  return Math.min(Math.max(zoomFactor, MAIN_WINDOW_MIN_ZOOM_FACTOR), MAIN_WINDOW_MAX_ZOOM_FACTOR);
};

const applyWindowZoomFactor = (zoomFactor: number, reason: string) => {
  const normalizedZoomFactor = normalizeZoomFactor(zoomFactor);
  const existingZoomFactor = mainWindow.webContents.getZoomFactor();

  currentWindowZoomFactor = normalizedZoomFactor;

  if (Math.abs(existingZoomFactor - normalizedZoomFactor) > 0.001) {
    mainWindow.webContents.setZoomFactor(normalizedZoomFactor);
    logger.debug('Applied renderer zoom factor.', {
      reason,
      previousZoomFactor: existingZoomFactor,
      nextZoomFactor: normalizedZoomFactor
    });
  }
};

const persistWindowZoomFactor = async (zoomFactor: number) => {
  try {
    await saveUserSettings({ zoomFactor });
  } catch (error) {
    logger.error('Failed to persist renderer zoom factor.', { zoomFactor, error });
  }
};

const handleZoomFactorChanged = async () => {
  const zoomFactor = normalizeZoomFactor(mainWindow.webContents.getZoomFactor());

  if (Math.abs(zoomFactor - currentWindowZoomFactor) <= 0.001) {
    return;
  }

  currentWindowZoomFactor = zoomFactor;
  logger.debug('Persisting updated renderer zoom factor.', { zoomFactor });
  await persistWindowZoomFactor(zoomFactor);
};

const clearWindowSessionCache = async () => {
  try {
    await mainWindow.webContents.session.clearCache();
  } catch (err) {
    logger.debug('Failed to clear session cache on window hide:', { err });
  }
};

const restoreWindowZoomOnFocus = () => {
  applyWindowZoomFactor(currentWindowZoomFactor, 'window-focus');
};

const loadMainWindow = () => {
  if (IS_DEVELOPMENT && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    void mainWindow.loadFile(resolveRendererHtmlPath());
  }
};

const createWindow = async () => {
  if (IS_DEVELOPMENT) await installExtensions();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 700,
    minHeight: 500,
    minWidth: 700,
    title: 'Nora',
    webPreferences: {
      zoomFactor: currentWindowZoomFactor,
      preload: resolvePreloadPath()
    },
    visualEffectState: 'followWindow',
    roundedCorners: true,
    frame: false,
    backgroundColor: await getBackgroundColor(),
    icon: appIcon,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    show: false
  });

  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      logger.error('Renderer failed to load.', {
        errorCode,
        errorDescription,
        validatedURL,
        isMainFrame
      });
    }
  );

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logger.error('Renderer process gone.', {
      reason: details.reason,
      exitCode: details.exitCode
    });
  });

  mainWindow.webContents.on('console-message', (event) => {
    if (event.level === 'error') {
      logger.error('Renderer console error.', {
        message: event.message,
        sourceId: event.sourceId,
        lineNumber: event.lineNumber
      });
    }
  });

  mainWindow.once('ready-to-show', () => {
    logMemoryCheckpoint('ready-to-show');
    if (app.hasSingleInstanceLock()) {
      scheduleStartupLibraryTasks(abortController.signal);
    }
  });
  mainWindow.webContents.setWindowOpenHandler((data: { url: string }) => {
    shell.openExternal(data.url);
    return { action: 'deny' };
  });

  const hwnd = process.platform === 'win32' ? mainWindow.getNativeWindowHandle() : undefined;
  audioEngine.initMediaControls(hwnd, (event) => {
    logger.debug(`OS Media Control Event received: ${event}`);

    if (event === 'toggle') {
      void playbackService.togglePlayback();
    } else if (event === 'play') {
      void playbackService.togglePlayback(true);
    } else if (event === 'pause') {
      void playbackService.togglePlayback(false);
    } else if (event === 'next') {
      void playbackService.skipForward('USER_SKIP');
    } else if (event === 'previous') {
      playbackService.skipBackward();
    } else if (event === 'stop') {
      playbackService.stop();
    } else if (event === 'raise') {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  // mainWindow.on('closed', () => {
  //   // Dereference the window object
  //   mainWindow = null;
  // });
};

let hideWindowOnClose = false;
let isAppQuitting = false;
let hasBootstrapRun = false;
let hasLoggedStartupTiming = false;
let windowLoadStartMs: number | null = null;

export function updateHideWindowOnClose(value: boolean) {
  hideWindowOnClose = value;
}

function requestGracefulQuit(reason: string) {
  logger.info(`Received ${reason}. Initiating graceful shutdown...`);
  isAppQuitting = true;
  app.quit();
}

export function bootstrapMain(pendingSecondInstanceArgvs: string[][] = []): void {
  if (hasBootstrapRun) return;
  hasBootstrapRun = true;

  process.on('SIGINT', () => requestGracefulQuit('SIGINT'));
  process.on('SIGTERM', () => requestGracefulQuit('SIGTERM'));

  app
    .whenReady()
    .then(async () => {
      // Remove stale artwork temp files from prior crashed sessions before enabling IPC imports.
      const cleanupStart = performance.now();
      await cleanupStaleArtworkTempFiles();
      recordStartupPhase('startup.cleanupStaleArtworkTempFiles', performance.now() - cleanupStart);
      powerMonitor.on('shutdown', () => requestGracefulQuit('system shutdown'));

      const settingsStart = performance.now();
      const {
        windowState,
        zoomFactor,
        traySingleClickTogglesWindow = false,
        hideWindowOnClose: userHideWindowOnClose = false
      } = await getUserSettings();
      recordStartupPhase('startup.getUserSettings', performance.now() - settingsStart);

      hideWindowOnClose = userHideWindowOnClose;
      currentWindowZoomFactor = normalizeZoomFactor(zoomFactor);

      // protocol.registerFileProtocol('nora', registerFileProtocol);
      protocol.handle('nora', handleFileProtocol);

      if (BrowserWindow.getAllWindows().length === 0) {
        const createWindowStart = performance.now();
        windowLoadStartMs = createWindowStart;
        await createWindow();
        recordStartupPhase('startup.createWindow', performance.now() - createWindowStart);
      }

      if (windowState === 'maximized') mainWindow.maximize();

      if (!app.isDefaultProtocolClient(DEFAULT_APP_PROTOCOL)) {
        logger.info(
          'No default protocol registered. Starting the default protocol registration process.'
        );
        const res = app.setAsDefaultProtocolClient(DEFAULT_APP_PROTOCOL);

        if (res) logger.info('Default protocol registered successfully.');
        else logger.warn('Default protocol registration failed.');
      }

      tray = new Tray(appIcon);
      trayContextMenu = Menu.buildFromTemplate([
        {
          label: 'Show/Hide Nora',
          type: 'normal',
          click: () => (mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show()),
          role: 'hide'
        },
        { type: 'separator' },
        { label: 'Exit', type: 'normal', click: () => app.quit(), role: 'close' }
      ]);

      tray.setContextMenu(trayContextMenu);
      tray.setToolTip('Nora');

      if (traySingleClickTogglesWindow) {
        tray.addListener('click', () => {
          if (mainWindow.isVisible()) mainWindow.hide();
          else mainWindow.show();
        });
      } else {
        tray.addListener('click', () => tray.popUpContextMenu(trayContextMenu));
        tray.addListener('double-click', () => {
          if (mainWindow.isVisible()) mainWindow.hide();
          else mainWindow.show();
        });
      }

      mainWindow.webContents.once('did-finish-load', manageWindowFinishLoad);

      app.on('before-quit', (event) => {
        isAppQuitting = true;
        handleBeforeQuit(event);
      });

      mainWindow.on('close', (event) => {
        if (!isAppQuitting && hideWindowOnClose) {
          event.preventDefault();
          mainWindow.hide();
        }
      });

      mainWindow.on('hide', () => {
        playbackService.setRendererVisible(false);
        void clearWindowSessionCache();
      });

      mainWindow.on('show', () => {
        playbackService.setRendererVisible(true);
        manageTaskbarPlaybackButtonControls(mainWindow, true, isAudioPlaying);
      });

      mainWindow.on('moved', manageAppMoveEvent);

      mainWindow.on('resized', () => {
        manageAppMoveEvent();
        manageAppResizeEvent();
      });

      mainWindow.on('maximize', () => recordWindowState('maximized'));

      mainWindow.on('minimize', () => {
        playbackService.setRendererVisible(false);
        recordWindowState('minimized');
      });

      mainWindow.on('unmaximize', () => recordWindowState('normal'));

      mainWindow.on('restore', () => {
        playbackService.setRendererVisible(true);
        manageTaskbarPlaybackButtonControls(mainWindow, true, isAudioPlaying);
        recordWindowState('normal');
      });

      // app.setPath('crashDumps', path.join(app.getPath('userData'), 'crashDumps'));

      app.on('will-finish-launching', () => {
        crashReporter.start({ uploadToServer: false });
        logger.debug(`App startup command line arguments`, { args: process.argv });
      });

      mainWindow.webContents.addListener('zoom-changed', (_, dir) =>
        logger.debug(`Renderer zoomed ${dir}. ${mainWindow.webContents.getZoomLevel()}`)
      );
      mainWindow.on('focus', restoreWindowZoomOnFocus);
      mainWindow.webContents.on('zoom-changed', () => {
        void handleZoomFactorChanged();
      });

      // ? / / / / / / / / /  IPC RENDERER EVENTS  / / / / / / / / / / / /
      if (mainWindow) {
        playbackService.configure({
          sendToRenderer: (channel, payload) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send(channel, payload);
            }
          },
          onPlaybackStateSideEffects: (isPlaying) => {
            toggleAudioPlayingState(isPlaying);
          },
          sendNotification: (messageCode, data) => {
            sendMessageToRenderer({ messageCode, data });
          }
        });

        initializeIPC(mainWindow, abortController.signal);
        loadMainWindow();

        void (async () => {
          try {
            await clearSmtcCoversFolder();
          } catch (error) {
            logger.warn('Failed to clear SMTC covers folder before playback initialization.', {
              error
            });
          }

          try {
            await playbackService.initialize();
          } catch (error) {
            logger.error('Failed to initialize playback service.', { error });
          }

          for (const argv of pendingSecondInstanceArgvs) {
            await handleSecondInstances(undefined, argv);
          }
        })();

        void flushListenBrainzQueue();
        checkForUpdates();
        //  / / / / / / / / / / / GLOBAL SHORTCUTS / / / / / / / / / / / / / /
        // globalShortcut.register('F5', () => {
        //   const isFocused = mainWindow.isFocused();
        //   logger('USER REQUESTED RENDERER REFRESH USING GLOBAL SHORTCUT.', {
        //     isFocused,
        //   });
        //   if (isFocused) restartRenderer();
        // });

        globalShortcut.register('F12', () => {
          logger.debug(
            'User requested for devtools using global shortcut. Request wont be served.'
          );
          // mainWindow.webContents.openDevTools({ mode: 'detach', activate: true });
        });
      }
      return undefined;
    })
    .catch((error) => logger.error('Error occurred when starting the app.', { error }));
}

app.on('activate', () => {
  if (mainWindow) {
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  app.quit();
});

const STARTUP_BACKGROUND_TASKS_DELAY_MS = 2000;

async function runDeferredDatabaseMaintenance(signal: AbortSignal): Promise<void> {
  if (signal.aborted || !isDatabaseInitialized()) return;

  const pruneStart = performance.now();
  try {
    await pruneCorruptedDatabaseArchives(DB_PATH);
    logger.debug('[Startup] Deferred corrupt archive prune finished.', {
      durationMs: Number((performance.now() - pruneStart).toFixed(2))
    });
  } catch (error) {
    logger.warn('Failed to prune old corrupted database archives.', { error });
  }

  if (signal.aborted || !isDatabaseInitialized()) return;

  const backupStart = performance.now();
  try {
    await createDatabaseBackup(getPGliteInstance());
    logger.debug('[Startup] Deferred database backup check finished.', {
      durationMs: Number((performance.now() - backupStart).toFixed(2))
    });
  } catch (error) {
    logger.warn('Failed to create deferred startup database backup.', { error });
  }
}

/**
 * Defers heavy startup library reconciliation, file watching, and audio feature indexing so the
 * initial window paint and renderer IPC hydration complete without PGlite/CPU contention.
 */
function scheduleStartupLibraryTasks(signal: AbortSignal): void {
  if (signal.aborted) return;

  const timer = setTimeout(() => {
    signal.removeEventListener('abort', onAbort);
    if (signal.aborted) return;

    logger.info('Started checking for new songs during the application start.');
    void getUserSettings()
      .then((settings) => {
        toggleVerboseLogs(Boolean(settings.saveVerboseLogs));
      })
      .catch((err) => {
        logger.debug('Failed to apply initial verbose logging setting.', { err });
      });
    setWorkerCountProvider(async () => {
      const settings = await getUserSettings();
      return settings.uiPreferences.parsingWorkerCount ?? 0;
    });
    void reconcileLibraryFolders(signal)
      .then(() => {
        if (signal.aborted) return undefined;
        return startWatchingAllRoots();
      })
      .catch((error) => {
        logger.error('Failed to reconcile or watch library folders on startup.', { error });
      })
      .finally(() => {
        if (signal.aborted) return;
        void runDeferredDatabaseMaintenance(signal);
        startBackgroundFeatureIndexer().catch((error) => {
          logger.error('Failed to start background feature indexer.', { error });
        });
      });
  }, STARTUP_BACKGROUND_TASKS_DELAY_MS);

  const onAbort = () => {
    clearTimeout(timer);
  };

  timer.unref();
  signal.addEventListener('abort', onAbort, { once: true });
}

// / / / / / / / / / / / / / / / / / / / / / / / / / / / /
async function manageWindowFinishLoad() {
  const { mainWindowHeight, mainWindowWidth, mainWindowX, mainWindowY } = await getUserSettings();

  if (mainWindowX !== null && mainWindowY !== null) {
    mainWindow.setPosition(mainWindowX, mainWindowY, true);
  } else {
    mainWindow.center();
    const [x, y] = mainWindow.getPosition();
    await saveUserSettings({ mainWindowX: x, mainWindowY: y });
  }

  if (mainWindowWidth !== null && mainWindowHeight !== null) {
    mainWindow.setSize(
      mainWindowWidth || MAIN_WINDOW_DEFAULT_SIZE_X,
      mainWindowHeight || MAIN_WINDOW_DEFAULT_SIZE_Y,
      true
    );
  }

  applyWindowZoomFactor(currentWindowZoomFactor, 'window-finish-load');
  // oxlint-disable-next-line promise/no-nesting
  mainWindow.webContents
    .setVisualZoomLevelLimits(1, 1)
    .catch((error) => logger.error('Failed to set visual zoom limits.', { error }));

  mainWindow.show();
  if (!hasLoggedStartupTiming) {
    hasLoggedStartupTiming = true;
    if (windowLoadStartMs !== null) {
      recordStartupPhase('startup.windowFinishLoad', performance.now() - windowLoadStartMs);
    }
    const summary = getStartupTimingSummary();
    logger.debug(formatStartupTimingSummary(summary), { summary });
  }
  manageWindowPositionInMonitor();

  if (IS_DEVELOPMENT) mainWindow.webContents.openDevTools({ mode: 'detach', activate: true });

  logger.debug(`Starting up the renderer.`);
  logMemoryCheckpoint('window-finish-load');

  manageTaskbarPlaybackButtonControls(mainWindow, true, isAudioPlaying);

  nativeTheme.addListener('updated', () => {
    watchForSystemThemeChanges();
    manageTaskbarPlaybackButtonControls(mainWindow, true, isAudioPlaying);
  });
}

let asyncOperationDone = false;
let isQuitCleanupRunning = false;
function handleBeforeQuit(event: Electron.Event) {
  if (asyncOperationDone) return;
  event.preventDefault();
  if (isQuitCleanupRunning) return;
  isQuitCleanupRunning = true;

  void (async () => {
    try {
      try {
        await clearDiscordRpcActivity(true);
      } catch (error) {
        logger.error('Optional cleanup functions failed when quiting the app.', { error });
      }

      const promise1 = savePendingSongLyrics(currentSongPath, true);
      const promise2 = savePendingMetadataUpdates(currentSongPath, true);
      const promise3 = closeAllAbortControllers();
      const promise4 = stopAllFolderWatchers();
      const promise5 = clearTempArtworkFolder();
      const promise6 = clearSmtcCoversFolder();
      const promise7 = shutdownWorkerPool();

      await Promise.all([promise1, promise2, promise3, promise4, promise5, promise6, promise7]);

      stopBackgroundFeatureIndexer();
      await playbackService.flushPersistence();

      try {
        playbackService.destroy();
        audioEngine.destroy();
      } catch (err) {
        logger.error('Failed to destroy audio-engine during quit', { err });
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app/beforeQuitEvent');
      }
      if (isDatabaseInitialized()) {
        try {
          await createDatabaseBackup(getPGliteInstance());
        } catch (error) {
          logger.warn('Failed to create database backup during quit.', { error });
        }
      }
      await closeDatabaseInstance();

      logger.debug(`Quiting Nora`, { uptime: `${Math.floor(process.uptime())} seconds` });
    } catch (error) {
      console.error(error);
      logger.error('Error occurred when quiting the app.', { error });
    } finally {
      asyncOperationDone = true;
      app.quit();
    }
  })();
}

export function toggleAudioPlayingState(isPlaying: boolean) {
  logger.debug(`Player playback status : ${isPlaying}`, { isPlaying });
  isAudioPlaying = isPlaying;
  manageTaskbarPlaybackButtonControls(mainWindow, true, isPlaying);
}

export function toggleOnBatteryPower() {
  isOnBatteryPower = powerMonitor.isOnBatteryPower();
  mainWindow.webContents.send('app/isOnBatteryPower', isOnBatteryPower);
}

export function sendMessageToRenderer(props: MessageToRendererProps) {
  const { messageCode, data } = props;

  mainWindow.webContents.send('app/sendMessageToRendererEvent', messageCode, data);
}

let dataUpdateEventTimeOutId: NodeJS.Timeout;
let dataEventsCache: DataUpdateEvent[] = [];
export function dataUpdateEvent(
  dataType: DataUpdateEventTypes,
  data = [] as number[],
  message?: string
) {
  if (dataUpdateEventTimeOutId) clearTimeout(dataUpdateEventTimeOutId);
  logger.debug(`Data update event fired.`, { dataType, data, message });
  addEventsToCache(dataType, data, message);
  dataUpdateEventTimeOutId = setTimeout(() => {
    logger.verbose('Data Events Cache', { dataEventsCache });
    mainWindow.webContents.send('app/dataUpdateEvent', dataEventsCache, data, message);
    dataEventsCache = [];
  }, 1000);
}

function addEventsToCache(dataType: DataUpdateEventTypes, data = [] as number[], message?: string) {
  for (let i = 0; i < dataEventsCache.length; i += 1) {
    if (dataEventsCache[i].dataType === dataType) {
      if (data.length > 0 || message) {
        return dataEventsCache[i].eventData.push({ data, message });
      }
      return undefined;
    }
  }

  const obj = {
    dataType,
    eventData: data.length > 0 || message ? [{ data, message }] : []
  } as DataUpdateEvent;
  return dataEventsCache.push(obj);
}

// function registerFileProtocol(request: { url: string }, callback: (arg: string) => void) {
//   const urlWithQueries = decodeURI(request.url).replace(
//     /nora:[/\\]{1,2}localfiles[/\\]{1,2}/gm,
//     ''
//   );

//   try {
//     const [url] = urlWithQueries.split('?');
//     return callback(url);

//   } catch (error) {
//     logger.error(`Failed to locate a resource in the system.`, { urlWithQueries, error });
//     return callback('404');
//   }
// }

// const handleFileProtocol = async (request: GlobalRequest): Promise<GlobalResponse> => {
//   try {
//     const urlWithQueries = decodeURI(request.url).replace(
//       /(nora:[\/\\]{1,2}localfiles[\/\\]{1,2})|(\?ts\=\d+$)?/gm,
//       ''
//     );
//     let [fileDir] = urlWithQueries.split('?');

//     if (os.platform() === 'darwin') fileDir = '/' + fileDir;

//     // logger.verbose('Serving file from nora://', { filePath });

//     const asFileUrl = pathToFileURL(fileDir).toString();
//     const filePath = fileURLToPath(asFileUrl);

//     if (filePath.startsWith('..')) {
//       return new Response('Invalid URL (not absolute)', {
//         status: 400
//       });
//     }

//     const rangeHeader = request.headers.get('Range');
//     let response;
//     if (!rangeHeader) {
//       response = await net.fetch(asFileUrl);
//     } else {
//       response = await net.fetch(asFileUrl, {
//         headers: {
//           Range: rangeHeader
//         }
//       });
//     }

//     response.headers.set('X-Content-Type-Options', 'nosniff');

//     return response;
//   } catch (error) {
//     logger.error('Error handling media protocol:', { error });
//     return new Response('Internal Server Error', { status: 500 });
//   }
// };

export const setCurrentSongPath = (songPath: string) => {
  currentSongPath = songPath;
  savePendingSongLyrics(currentSongPath, false);
  savePendingMetadataUpdates(currentSongPath, true);
};

export const getCurrentSongPath = () => currentSongPath;

export async function showOpenDialog(openDialogOptions = DEFAULT_OPEN_DIALOG_OPTIONS) {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, openDialogOptions);

  if (canceled) {
    logger.debug('User cancelled the folder selection popup.');
    throw new Error('PROMPT_CLOSED_BEFORE_INPUT' as MessageCodes);
  }
  return filePaths;
}

export async function showSaveDialog(saveDialogOptions = DEFAULT_SAVE_DIALOG_OPTIONS) {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, saveDialogOptions);

  if (canceled) {
    logger.debug('User cancelled the folder selection popup.');
    throw new Error('PROMPT_CLOSED_BEFORE_INPUT' as MessageCodes);
  }
  return filePath;
}

function manageAppMoveEvent() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isFullScreen() || playerType === 'full')
    return;
  const [x, y] = mainWindow.getPosition();
  logger.debug(`User moved the player`, { playerType, coordinates: { x, y } });

  if (playerType === 'mini') saveUserSettings({ miniPlayerX: x, miniPlayerY: y });
  else if (playerType === 'normal') saveUserSettings({ mainWindowX: x, mainWindowY: y });
}

function manageAppResizeEvent() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isFullScreen() || playerType === 'full')
    return;
  const [x, y] = mainWindow.getSize();
  logger.debug(`User resized the player`, { playerType, coordinates: { x, y } });

  if (playerType === 'mini') saveUserSettings({ miniPlayerWidth: x, miniPlayerHeight: y });
  else if (playerType === 'normal') saveUserSettings({ mainWindowWidth: x, mainWindowHeight: y });
}

async function handleSecondInstances(_: unknown, argv: string[]) {
  logger.debug('User requested for a second instance of the app.');
  if (app.hasSingleInstanceLock()) {
    if (mainWindow?.isMinimized()) mainWindow?.restore();
    mainWindow?.focus();
  }
  process.argv = argv;

  manageSecondInstanceArgs(argv);
  const startupSong = await checkForStartUpSongs();
  if (startupSong) {
    await playbackService.playUnknownSource(startupSong.path, true).catch((err) => {
      logger.error('Failed to play startup song from second instance', { error: String(err) });
    });
  }
}

function manageSecondInstanceArgs(_args: string[]) {
  return undefined;
}

export function restartApp(reason: string, noQuitEvents = false) {
  logger.debug(`Requested a full app refresh.`, { reason });

  if (!noQuitEvents) {
    mainWindow.webContents.send('app/beforeQuitEvent');
    savePendingSongLyrics(currentSongPath, true);
    savePendingMetadataUpdates(currentSongPath, true);
    closeAllAbortControllers();
    void stopAllFolderWatchers();
  }
  app.relaunch();
  app.exit(0);
}

export async function revealSongInFileExplorer(songId: number) {
  const song = await getSongById(songId);

  if (song) return shell.showItemInFolder(song.path);

  logger.warn(
    `Revealing song file in explorer failed because song couldn't be found in the library.`,
    { songId }
  );
  return sendMessageToRenderer({ messageCode: 'OPEN_SONG_IN_EXPLORER_FAILED' });
}

const songsOutsideLibraryData: AudioPlayerData[] = [];

export const getSongsOutsideLibraryData = () => songsOutsideLibraryData;

export const addToSongsOutsideLibraryData = (data: AudioPlayerData) =>
  songsOutsideLibraryData.push(data);

export const updateSongsOutsideLibraryData = (
  songidOrPath: string | number,
  data: AudioPlayerData
): void => {
  for (let i = 0; i < songsOutsideLibraryData.length; i += 1) {
    if (
      songsOutsideLibraryData[i].path === songidOrPath ||
      songsOutsideLibraryData[i].songId === songidOrPath
    ) {
      songsOutsideLibraryData[i] = data;
      return undefined;
    }
  }

  const errMessage = `songIdOrPath didn't exist on songsOutsideLibraryData.`;
  logger.error(errMessage, { songidOrPath, songsOutsideLibraryData });
  throw new Error(errMessage);
};

export async function getImagefileLocation() {
  const filePaths = await showOpenDialog({
    title: 'Select an Image',
    buttonLabel: 'Select Image',
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'webp', 'png'] }],
    properties: ['openFile']
  });
  return filePaths[0];
}

export async function getFolderLocation() {
  const folderPaths = await showOpenDialog({
    title: 'Select a Folder',
    buttonLabel: 'Select Folder',
    properties: ['createDirectory', 'openDirectory']
  });
  return folderPaths[0];
}

export async function resetApp(isRestartApp = true) {
  logger.debug('Started the resetting process of the app.');
  try {
    await mainWindow.webContents.session.clearStorageData();
    await resetAppData();

    logger.debug(`Successfully reset the app. Restarting the app now.`);
    sendMessageToRenderer({ messageCode: 'RESET_SUCCESSFUL' });
  } catch (error) {
    sendMessageToRenderer({ messageCode: 'RESET_FAILED' });
    logger.error(`Error occurred when resetting the app. Reloading the app now.`, { error });
  } finally {
    logger.debug(`Reloading the ${isRestartApp ? 'app' : 'renderer'}`);

    restartApp('App reset.');
    // else mainWindow.webContents.reload();
  }
}

export function updateTraySingleClickBehavior(traySingleClickTogglesWindow: boolean) {
  tray.removeAllListeners('click');
  tray.removeAllListeners('double-click');

  if (traySingleClickTogglesWindow) {
    tray.addListener('click', () => {
      if (mainWindow.isVisible()) mainWindow.hide();
      else mainWindow.show();
    });
  } else {
    tray.addListener('click', () => tray.popUpContextMenu(trayContextMenu));
    tray.addListener('double-click', () => {
      if (mainWindow.isVisible()) mainWindow.hide();
      else mainWindow.show();
    });
  }

  saveUserSettings({ traySingleClickTogglesWindow });
}

export function toggleMiniPlayerAlwaysOnTop(isMiniPlayerAlwaysOnTop: boolean) {
  if (mainWindow) {
    if (playerType === 'mini') mainWindow.setAlwaysOnTop(isMiniPlayerAlwaysOnTop);

    saveUserSettings({ isMiniPlayerAlwaysOnTop });
  }
}

export async function getRendererLogs(
  mes: string | Error,
  data?: Record<string, unknown>,
  messageType: LogMessageTypes = 'INFO',
  forceWindowRestart = false,
  forceMainRestart = false
) {
  const message = typeof mes === 'string' ? mes : mes.message;
  const type = messageType.toLowerCase() as Lowercase<LogMessageTypes>;

  logger[type](message, { data });

  if (forceWindowRestart) return mainWindow.reload();
  if (forceMainRestart) {
    app.relaunch();
    return app.exit();
  }
  return undefined;
}

function recordWindowState(state: WindowState) {
  logger.debug(`Window state changed`, { state });

  saveUserSettings({ windowState: state });
}

export function restartRenderer() {
  mainWindow.webContents.send('app/beforeQuitEvent');
  mainWindow.reload();
  if (playerType !== 'normal') {
    changePlayerType('normal');
    logger.debug('App toggled back to the main window due to an app refresh.');
  }
}

async function watchForSystemThemeChanges() {
  // This event only occurs when system theme changes
  const { useSystemTheme } = await getUserSettings();

  const theme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  if (IS_DEVELOPMENT && useSystemTheme)
    sendMessageToRenderer({ messageCode: 'APP_THEME_CHANGE', data: { theme } });

  if (useSystemTheme) await changeAppTheme('system');
  else logger.debug(`System theme changed`, { theme });
}

export function setWindowButtonVisibility(visible: boolean) {
  if (
    process.platform === 'darwin' &&
    mainWindow &&
    !mainWindow.isDestroyed() &&
    typeof mainWindow.setWindowButtonVisibility === 'function'
  ) {
    mainWindow.setWindowButtonVisibility(visible);
  }
}

export async function changePlayerType(type: PlayerTypes) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const previousPlayerType = playerType;
    logger.debug(`Changed player type.`, { type, previousPlayerType });
    playerType = type;

    if (pendingLeaveFullScreenRestore) {
      mainWindow.removeListener('leave-full-screen', pendingLeaveFullScreenRestore);
      pendingLeaveFullScreenRestore = null;
    }

    const {
      mainWindowHeight,
      mainWindowWidth,
      miniPlayerHeight,
      miniPlayerWidth,
      mainWindowX,
      mainWindowY,
      miniPlayerX,
      miniPlayerY,
      isMiniPlayerAlwaysOnTop,
      uiPreferences
    } = await getUserSettings();

    const shouldAutoHideTitleBar = uiPreferences?.autoHidePlayerTitleBar ?? true;
    const shouldUseTrueFullScreen = uiPreferences?.useTrueFullScreenInFullScreenPlayer ?? true;

    if (type === 'mini') {
      if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
      wasMaximizedBeforeFullScreen = false;

      mainWindow.setMaximumSize(MINI_PLAYER_MAX_SIZE_X, MINI_PLAYER_MAX_SIZE_Y);
      mainWindow.setMinimumSize(MINI_PLAYER_MIN_SIZE_X, MINI_PLAYER_MIN_SIZE_Y);
      mainWindow.setAlwaysOnTop(isMiniPlayerAlwaysOnTop);

      if (miniPlayerWidth !== null && miniPlayerHeight !== null) {
        mainWindow.setSize(miniPlayerWidth, miniPlayerHeight, true);
      } else mainWindow.setSize(MINI_PLAYER_MIN_SIZE_X, MINI_PLAYER_MIN_SIZE_Y, true);

      if (miniPlayerX !== null && miniPlayerY !== null) {
        mainWindow.setPosition(miniPlayerX, miniPlayerY, true);
      } else {
        mainWindow.center();
        const [x, y] = mainWindow.getPosition();
        await saveUserSettings({ miniPlayerX: x, miniPlayerY: y });
      }
      manageWindowOnDisplayMetricsChange();
      mainWindow.setAspectRatio(MINI_PLAYER_ASPECT_RATIO);
      setWindowButtonVisibility(!shouldAutoHideTitleBar);
    } else if (type === 'normal') {
      setWindowButtonVisibility(true);

      const restoreNormalWindowBounds = () => {
        pendingLeaveFullScreenRestore = null;
        if (!mainWindow || mainWindow.isDestroyed()) return;

        mainWindow.setMaximumSize(MAIN_WINDOW_MAX_SIZE_X, MAIN_WINDOW_MAX_SIZE_Y);
        mainWindow.setMinimumSize(MAIN_WINDOW_MIN_SIZE_X, MAIN_WINDOW_MIN_SIZE_Y);
        mainWindow.setAlwaysOnTop(false);

        if (mainWindowWidth !== null && mainWindowHeight !== null) {
          mainWindow.setSize(mainWindowWidth, mainWindowHeight, true);
        } else mainWindow.setSize(MAIN_WINDOW_DEFAULT_SIZE_X, MAIN_WINDOW_DEFAULT_SIZE_Y, true);

        if (mainWindowX !== null && mainWindowY !== null) {
          mainWindow.setPosition(mainWindowX, mainWindowY, true);
        } else {
          mainWindow.center();
          const [x, y] = mainWindow.getPosition();
          void saveUserSettings({ mainWindowX: x, mainWindowY: y });
        }
        manageWindowOnDisplayMetricsChange();
        mainWindow.setAspectRatio(MAIN_WINDOW_ASPECT_RATIO);

        if (wasMaximizedBeforeFullScreen) {
          wasMaximizedBeforeFullScreen = false;
          mainWindow.maximize();
        }
      };

      if (mainWindow.isFullScreen()) {
        if (process.platform === 'darwin') {
          pendingLeaveFullScreenRestore = restoreNormalWindowBounds;
          mainWindow.once('leave-full-screen', restoreNormalWindowBounds);
          mainWindow.setFullScreen(false);
        } else {
          mainWindow.setFullScreen(false);
          restoreNormalWindowBounds();
        }
      } else {
        restoreNormalWindowBounds();
      }
    } else {
      if (previousPlayerType === 'normal') {
        wasMaximizedBeforeFullScreen = mainWindow.isMaximized();
      }

      mainWindow.setMaximumSize(MAIN_WINDOW_MAX_SIZE_X, MAIN_WINDOW_MAX_SIZE_Y);
      mainWindow.setMinimumSize(MAIN_WINDOW_MIN_SIZE_X, MAIN_WINDOW_MIN_SIZE_Y);
      mainWindow.setAspectRatio(MAIN_WINDOW_ASPECT_RATIO);

      if (shouldUseTrueFullScreen) {
        mainWindow.setFullScreen(true);
      } else {
        setWindowButtonVisibility(!shouldAutoHideTitleBar);
      }
    }
  }
}

function manageWindowOnDisplayMetricsChange() {
  const bounds = mainWindow.getBounds();
  const displays = screen.getAllDisplays();
  // Use rectangle overlap so a partially visible window counts as on-screen
  // (otherwise a window straddling a display edge gets teleported to the primary).
  const isOnAnyDisplay = displays.some((display) => {
    const { x, y, width, height } = display.workArea;
    return (
      bounds.x < x + width &&
      bounds.x + bounds.width > x &&
      bounds.y < y + height &&
      bounds.y + bounds.height > y
    );
  });

  if (!isOnAnyDisplay) {
    const primaryDisplay = screen.getPrimaryDisplay();
    const newX = primaryDisplay.workArea.x;
    const newY = primaryDisplay.workArea.y;

    const reposition = () => {
      mainWindow.setPosition(newX, newY);

      // Persist the corrected coordinates so stale values don't cause a
      // repeat correction on the next launch (CodeRabbit minor finding).
      if (playerType === 'mini') {
        saveUserSettings({ miniPlayerX: newX, miniPlayerY: newY });
      } else {
        saveUserSettings({ mainWindowX: newX, mainWindowY: newY });
      }

      logger.debug('Window was off-screen; moved to primary display', {
        previousPosition: { x: bounds.x, y: bounds.y },
        newPosition: { x: newX, y: newY }
      });
    };

    if (mainWindow.fullScreen) {
      // On macOS the fullscreen-exit animation takes ~500 ms; calling
      // setPosition during the animation is a no-op.  Defer repositioning
      // until the animation completes (CodeRabbit major finding).
      mainWindow.setFullScreen(false);
      mainWindow.once('leave-full-screen', reposition);
    } else {
      reposition();
    }
  }
}

function manageWindowPositionInMonitor() {
  manageWindowOnDisplayMetricsChange();

  screen.on('display-metrics-changed', () => manageWindowOnDisplayMetricsChange());
  // `display-metrics-changed` is only fired for resolution / scale changes on
  // existing displays; a hot-unplugged monitor fires `display-removed` instead.
  screen.on('display-removed', () => manageWindowOnDisplayMetricsChange());
}

export async function toggleAutoLaunch(autoLaunchState: boolean) {
  const options = app.getLoginItemSettings();
  const { openWindowAsHiddenOnSystemStart } = await getUserSettings();

  logger.debug(`Auto launch state changed`, { openAtLogin: options.openAtLogin });

  app.setLoginItemSettings({
    openAtLogin: autoLaunchState,
    name: 'Nora',
    args: openWindowAsHiddenOnSystemStart ? ['--hidden'] : []
  });

  await saveUserSettings({ openWindowAsHiddenOnSystemStart });
}

export const checkIfConnectedToInternet = () => net.isOnline();

export function allowScreenSleeping() {
  logger.debug('Requested to allow screen sleeping.');
  if (powerSaveBlockerId) {
    powerSaveBlocker.stop(powerSaveBlockerId);
    powerSaveBlockerId = null;
  }
}

export function stopScreenSleeping() {
  allowScreenSleeping();
  powerSaveBlockerId = powerSaveBlocker.start('prevent-display-sleep');
  logger.debug('Screen sleeping prevented.', { powerSaveBlockerId });
}
