import { appendFileSync, mkdirSync } from 'fs';
import path from 'path';

import { app, dialog, protocol } from 'electron';

import { getAppInfo } from './utils/getAppInfo';
import { markStartupOrigin, recordStartupPhase } from './utils/startupProfiler';

const IS_DEVELOPMENT = !app.isPackaged || process.env.NODE_ENV === 'development';

if (IS_DEVELOPMENT) {
  app.setPath('userData', path.join(app.getPath('appData'), 'nora-dev'));
}

const padTwo = (value: number): string => (value >= 10 ? String(value) : `0${value}`);

const getDailyLogFilePath = (): string => {
  const now = new Date();
  const datePart = `${now.getFullYear()}-${padTwo(now.getMonth() + 1)}-${padTwo(now.getDate())}`;
  const state = IS_DEVELOPMENT ? 'dev' : 'prod';
  return path.join(app.getPath('userData'), 'logs', `${datePart}.${state}.log.txt`);
};

const logFatalBootstrapError = (error: unknown): void => {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  const logPath = getDailyLogFilePath();

  try {
    mkdirSync(path.dirname(logPath), { recursive: true });
    const entry = JSON.stringify({
      data: { APP_INFO: getAppInfo(), error: { message, stack } },
      level: 'error',
      message: 'Fatal error during main process bootstrap',
      process: 'MAIN',
      timestamp: new Date().toISOString()
    });
    appendFileSync(logPath, `${entry}\n`, 'utf8');
  } catch (writeError) {
    console.error('[Nora] Failed to write fatal bootstrap error to log file:', writeError);
  }

  console.error('[Nora] Fatal error during main process bootstrap:', error);

  try {
    dialog.showErrorBox(
      'Nora — Startup Error',
      [
        'Nora encountered a fatal error during startup and had to close.',
        '',
        message,
        '',
        `Log file: ${logPath}`
      ].join('\n')
    );
  } catch (dialogError) {
    console.error('[Nora] Failed to display fatal error dialog:', dialogError);
  }
};

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  console.warn('[Nora] Another app instance is currently active. Exiting immediately.');
  app.exit(0);
} else {
  // Buffer second-instance requests arriving while startup recovery / backup is pending so
  // associated audio file arguments are not lost before main.ts attaches its handler.
  const pendingSecondInstanceArgvs: string[][] = [];
  const bufferSecondInstance = (_event: Electron.Event, argv: string[]) => {
    pendingSecondInstanceArgvs.push(argv);
  };
  app.on('second-instance', bufferSecondInstance);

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

  markStartupOrigin();

  void (async () => {
    try {
      const whenReadyStart = performance.now();
      const whenReadyPromise = app.whenReady().then(() => {
        recordStartupPhase('app.whenReady', performance.now() - whenReadyStart);
        return undefined;
      });

      const dbRecoveryStart = performance.now();
      const dbRecoveryPromise = import('./db/recovery').then(
        async ({ initializeDatabaseWithRecovery }) => {
          const ready = await initializeDatabaseWithRecovery();
          recordStartupPhase('db.recoveryTotal', performance.now() - dbRecoveryStart);
          return ready;
        }
      );

      const [, dbReady] = await Promise.all([whenReadyPromise, dbRecoveryPromise]);

      if (!dbReady) {
        app.removeListener('second-instance', bufferSecondInstance);
        app.exit(1);
        return;
      }

      const importMainStart = performance.now();
      const { bootstrapMain } = await import('./main');
      recordStartupPhase('import.main', performance.now() - importMainStart);
      app.removeListener('second-instance', bufferSecondInstance);

      const bootstrapStart = performance.now();
      bootstrapMain(pendingSecondInstanceArgvs);
      recordStartupPhase('bootstrapMain', performance.now() - bootstrapStart);
    } catch (error) {
      app.removeListener('second-instance', bufferSecondInstance);
      logFatalBootstrapError(error);
      app.exit(1);
    }
  })();
}
