import { EventEmitter } from 'node:events';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCheckIfConnectedToInternet = vi.fn(() => true);
const mockSendMessageToRenderer = vi.fn();
const mockWebContentsSend = vi.fn();
const mockMainWindow = {
  isDestroyed: vi.fn(() => false),
  webContents: {
    send: mockWebContentsSend
  }
};

const mockApp = {
  isPackaged: true
};

class MockAutoUpdater extends EventEmitter {
  autoDownload = true;
  forceDevUpdateConfig = false;
  checkForUpdates = vi.fn(async () => undefined);
  downloadUpdate = vi.fn(async () => undefined);
  quitAndInstall = vi.fn();
}

let mockAutoUpdater: MockAutoUpdater;

vi.mock('electron', () => ({
  app: mockApp
}));

vi.mock('electron-updater', () => ({
  default: {
    get autoUpdater() {
      return mockAutoUpdater;
    }
  }
}));

vi.mock('../../../src/main/logger', () => ({
  default: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

vi.mock('../../../src/main/main', () => ({
  checkIfConnectedToInternet: () => mockCheckIfConnectedToInternet(),
  sendMessageToRenderer: (payload: unknown) => mockSendMessageToRenderer(payload),
  get mainWindow() {
    return mockMainWindow;
  }
}));

describe('src/main/update', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    mockApp.isPackaged = true;
    mockCheckIfConnectedToInternet.mockReturnValue(true);
    mockAutoUpdater = new MockAutoUpdater();
  });

  it('skips check in unpackaged dev mode and resolves to UNKNOWN', async () => {
    mockApp.isPackaged = false;
    const { default: checkForUpdates, getAppUpdateStatus } =
      await import('../../../src/main/update');

    const status = await checkForUpdates();
    expect(status).toEqual({ state: 'UNKNOWN' });
    expect(getAppUpdateStatus()).toEqual({ state: 'UNKNOWN' });
    expect(mockAutoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('reports NO_NETWORK_CONNECTION when offline', async () => {
    mockCheckIfConnectedToInternet.mockReturnValue(false);
    const { default: checkForUpdates } = await import('../../../src/main/update');

    const status = await checkForUpdates();
    expect(status).toEqual({ state: 'NO_NETWORK_CONNECTION' });
    expect(mockWebContentsSend).toHaveBeenCalledWith('app/updateStateChange', {
      state: 'NO_NETWORK_CONNECTION'
    });
  });

  it('stays silent on background update-not-available, but notifies on manual check', async () => {
    const { default: checkForUpdates, getAppUpdateStatus } =
      await import('../../../src/main/update');

    mockAutoUpdater.checkForUpdates.mockImplementationOnce(async () => {
      mockAutoUpdater.emit('update-not-available', { version: '4.0.0-alpha.6' });
    });

    await checkForUpdates({ isManual: false });
    expect(getAppUpdateStatus()).toEqual({ state: 'LATEST', latestVersion: '4.0.0-alpha.6' });
    expect(mockSendMessageToRenderer).not.toHaveBeenCalled();

    mockAutoUpdater.checkForUpdates.mockImplementationOnce(async () => {
      mockAutoUpdater.emit('update-not-available', { version: '4.0.0-alpha.6' });
    });

    await checkForUpdates({ isManual: true });
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'APP_UPDATE_NOT_AVAILABLE',
      data: { version: '4.0.0-alpha.6' }
    });
  });

  it('tracks update-available, download-progress, and update-downloaded lifecycle', async () => {
    const {
      default: checkForUpdates,
      downloadAppUpdate,
      getAppUpdateStatus
    } = await import('../../../src/main/update');

    mockAutoUpdater.checkForUpdates.mockImplementationOnce(async () => {
      mockAutoUpdater.emit('update-available', { version: '4.0.0-alpha.7' });
    });

    await checkForUpdates();
    expect(getAppUpdateStatus()).toEqual({ state: 'OLD', latestVersion: '4.0.0-alpha.7' });
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'APP_UPDATE_AVAILABLE',
      data: { version: '4.0.0-alpha.7' }
    });

    await downloadAppUpdate();
    expect(getAppUpdateStatus()).toEqual({
      state: 'DOWNLOADING',
      latestVersion: '4.0.0-alpha.7',
      downloadProgress: 0
    });

    mockAutoUpdater.emit('download-progress', { percent: 42.6 });
    expect(getAppUpdateStatus()).toEqual({
      state: 'DOWNLOADING',
      latestVersion: '4.0.0-alpha.7',
      downloadProgress: 43
    });
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'APP_UPDATE_PROGRESS',
      data: { total: 100, value: 43 }
    });

    mockAutoUpdater.emit('update-downloaded', { version: '4.0.0-alpha.7' });
    expect(getAppUpdateStatus()).toEqual({
      state: 'DOWNLOADED',
      latestVersion: '4.0.0-alpha.7',
      downloadProgress: 100
    });
    expect(mockSendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'APP_UPDATE_DOWNLOADED',
      data: { version: '4.0.0-alpha.7' }
    });
  });
});
