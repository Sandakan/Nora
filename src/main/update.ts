import { app } from 'electron';
import electronUpdater from 'electron-updater';

import logger from './logger';
import { checkIfConnectedToInternet, mainWindow, sendMessageToRenderer } from './main';

electronUpdater.autoUpdater.autoDownload = false;

let currentUpdateStatus: AppUpdateStatus = { state: 'UNKNOWN' };
let isManualCheckInProgress = false;
let isCheckInFlight = false;

function broadcastUpdateStatus(status: AppUpdateStatus) {
  currentUpdateStatus = status;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app/updateStateChange', status);
  }
}

export function getAppUpdateStatus(): AppUpdateStatus {
  return currentUpdateStatus;
}

electronUpdater.autoUpdater.on('checking-for-update', () => {
  broadcastUpdateStatus({
    state: 'CHECKING',
    latestVersion: currentUpdateStatus.latestVersion
  });
});

electronUpdater.autoUpdater.on('error', (error) => {
  const wasDownloading = currentUpdateStatus.state === 'DOWNLOADING';
  const wasManual = isManualCheckInProgress;
  isCheckInFlight = false;
  isManualCheckInProgress = false;

  logger.error('AutoUpdater encountered an error during update check/download.', { error });

  if (!checkIfConnectedToInternet()) {
    broadcastUpdateStatus({ state: 'NO_NETWORK_CONNECTION' });
    return;
  }

  const errorMessage = error instanceof Error ? error.message : String(error);
  broadcastUpdateStatus({
    state: 'ERROR',
    latestVersion: currentUpdateStatus.latestVersion,
    errorMessage
  });

  if (wasManual || wasDownloading) {
    sendMessageToRenderer({
      messageCode: 'APP_UPDATE_ERROR',
      data: { error: errorMessage }
    });
  }
});

electronUpdater.autoUpdater.on('update-available', (info) => {
  isCheckInFlight = false;
  isManualCheckInProgress = false;

  logger.info('AutoUpdater found a new update.', { version: info.version });
  broadcastUpdateStatus({
    state: 'OLD',
    latestVersion: info.version
  });
  sendMessageToRenderer({
    messageCode: 'APP_UPDATE_AVAILABLE',
    data: { version: info.version }
  });
});

electronUpdater.autoUpdater.on('update-not-available', (info) => {
  const shouldNotify = isManualCheckInProgress;
  isCheckInFlight = false;
  isManualCheckInProgress = false;

  logger.info('AutoUpdater: Current version is up-to-date.', { version: info?.version });
  broadcastUpdateStatus({
    state: 'LATEST',
    latestVersion: info?.version
  });

  if (shouldNotify) {
    sendMessageToRenderer({
      messageCode: 'APP_UPDATE_NOT_AVAILABLE',
      data: { version: info?.version }
    });
  }
});

electronUpdater.autoUpdater.on('download-progress', (progressObj) => {
  const percent = Math.max(0, Math.min(100, Math.round(progressObj.percent)));
  broadcastUpdateStatus({
    state: 'DOWNLOADING',
    latestVersion: currentUpdateStatus.latestVersion,
    downloadProgress: percent
  });
  sendMessageToRenderer({
    messageCode: 'APP_UPDATE_PROGRESS',
    data: {
      total: 100,
      value: percent
    }
  });
});

electronUpdater.autoUpdater.on('update-downloaded', (info) => {
  logger.info('AutoUpdater update downloaded successfully.', { version: info.version });
  broadcastUpdateStatus({
    state: 'DOWNLOADED',
    latestVersion: info.version,
    downloadProgress: 100
  });
  sendMessageToRenderer({
    messageCode: 'APP_UPDATE_DOWNLOADED',
    data: { version: info.version }
  });
});

export async function downloadAppUpdate() {
  if (currentUpdateStatus.state === 'DOWNLOADING') {
    logger.info('App update download already in progress.');
    return undefined;
  }

  if (currentUpdateStatus.state === 'DOWNLOADED') {
    logger.info('App update already downloaded.');
    return undefined;
  }

  logger.info('User requested to download app update.');
  broadcastUpdateStatus({
    state: 'DOWNLOADING',
    latestVersion: currentUpdateStatus.latestVersion,
    downloadProgress: 0
  });
  sendMessageToRenderer({
    messageCode: 'APP_UPDATE_PROGRESS',
    data: {
      total: 100,
      value: 0
    }
  });

  return electronUpdater.autoUpdater.downloadUpdate();
}

export function quitAndInstallAppUpdate() {
  logger.info('User requested to quit and install app update.');
  setImmediate(() => electronUpdater.autoUpdater.quitAndInstall());
}

export default async function checkForUpdates(options?: {
  isManual?: boolean;
}): Promise<AppUpdateStatus> {
  const isManual = options?.isManual ?? false;

  if (currentUpdateStatus.state === 'DOWNLOADING' || currentUpdateStatus.state === 'DOWNLOADED') {
    return currentUpdateStatus;
  }

  if (isCheckInFlight) {
    if (isManual) isManualCheckInProgress = true;
    return currentUpdateStatus;
  }

  if (!checkIfConnectedToInternet()) {
    broadcastUpdateStatus({ state: 'NO_NETWORK_CONNECTION' });
    return currentUpdateStatus;
  }

  // electron-updater skips checkForUpdates() in unpackaged builds unless forceDevUpdateConfig is enabled,
  // which would leave the UI stuck in CHECKING if we didn't short-circuit here.
  if (!app.isPackaged && !electronUpdater.autoUpdater.forceDevUpdateConfig) {
    logger.debug('Skipping autoUpdater check in unpackaged development build.');
    broadcastUpdateStatus({ state: 'UNKNOWN' });
    return currentUpdateStatus;
  }

  isCheckInFlight = true;
  isManualCheckInProgress = isManual;
  logger.info('Starting check for app updates.', { isManual });
  broadcastUpdateStatus({
    state: 'CHECKING',
    latestVersion: currentUpdateStatus.latestVersion
  });

  try {
    await electronUpdater.autoUpdater.checkForUpdates();
  } catch (error) {
    isCheckInFlight = false;
    isManualCheckInProgress = false;
    logger.error('Failed to check for app updates.', { error });
    const errorMessage = error instanceof Error ? error.message : String(error);
    broadcastUpdateStatus({
      state: 'ERROR',
      latestVersion: currentUpdateStatus.latestVersion,
      errorMessage
    });
  }

  return currentUpdateStatus;
}
