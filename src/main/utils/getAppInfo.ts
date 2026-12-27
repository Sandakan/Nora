import os from 'os';

import { app } from 'electron';

import roundTo from '../../common/roundTo';

const BYTES_TO_GB = 1024 * 1024 * 1024;

export interface AppInfo {
  environment: 'DEV' | 'PRODUCTION';
  appVersion: string;
  systemInfo: {
    cpu: string;
    os: string;
    architechture: string;
    platform: NodeJS.Platform;
    totalMemory: string;
  };
}

export const getAppInfo = (): AppInfo => {
  const isDev = !app.isPackaged || process.env.NODE_ENV === 'development';
  const totalMemoryBytes = os.totalmem();

  return {
    environment: isDev ? 'DEV' : 'PRODUCTION',
    appVersion: `v${app.getVersion()}`,
    systemInfo: {
      cpu: os.cpus()[0]?.model.trim() ?? 'Unknown CPU',
      os: os.release(),
      architechture: os.arch(),
      platform: os.platform(),
      totalMemory: `${totalMemoryBytes} (${roundTo(totalMemoryBytes / BYTES_TO_GB, 2)} GB)`
    }
  };
};
