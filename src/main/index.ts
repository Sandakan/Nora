import path from 'path';

import { app, protocol } from 'electron';

const IS_DEVELOPMENT = !app.isPackaged || process.env.NODE_ENV === 'development';

if (IS_DEVELOPMENT) {
  app.setPath('userData', path.join(app.getPath('appData'), 'nora-dev'));
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  console.warn('[Nora] Another app instance is currently active. Exiting immediately.');
  app.exit(0);
} else {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'nora',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true
      }
    }
  ]);

  if (process.platform === 'win32') {
    app.setAppUserModelId('com.sandakannipunajith.nora');
  }

  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');

  if (IS_DEVELOPMENT && process.env.REMOTE_DEBUGGING_PORT) {
    app.commandLine.appendSwitch('remote-debugging-port', process.env.REMOTE_DEBUGGING_PORT);
  }

  void import('./main')
    .then(({ bootstrapMain }) => bootstrapMain())
    .catch((error) => {
      console.error('[Nora] Fatal error during main process bootstrap:', error);
      app.exit(1);
    });
}
