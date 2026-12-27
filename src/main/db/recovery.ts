import fs from 'fs/promises';

import logger from '@main/logger';
import { getAppInfo } from '@main/utils/getAppInfo';
import { app, dialog } from 'electron';

import {
  archiveCorruptedDatabase,
  createDatabaseBackup,
  type DatabaseBackupInfo,
  listDatabaseBackups,
  pruneCorruptedDatabaseArchives
} from './backup';
import { DB_PATH, getPGliteInstance, initDatabase } from './db';

const tryCreateStartupBackup = async (): Promise<void> => {
  try {
    await createDatabaseBackup(getPGliteInstance());
  } catch (error) {
    logger.warn('Failed to create startup database backup.', { error });
  }
};

const formatErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  return String(error);
};

const restoreFromBackups = async (backups: DatabaseBackupInfo[]): Promise<boolean> => {
  for (const backup of backups) {
    try {
      logger.info('Attempting to restore database from backup.', {
        fileName: backup.fileName,
        createdAt: backup.createdAt.toISOString()
      });
      const bytes = await fs.readFile(backup.filePath);
      const blob = new Blob([bytes], { type: 'application/gzip' });
      await initDatabase({ loadDataDir: blob });
      logger.info('Successfully restored database from backup.', { fileName: backup.fileName });
      return true;
    } catch (error) {
      logger.error('Failed to restore database from backup.', {
        fileName: backup.fileName,
        error
      });
      await fs
        .rm(DB_PATH, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
        .catch(() => undefined);
    }
  }
  return false;
};

const promptRecoveryChoice = async (
  error: unknown,
  backups: DatabaseBackupInfo[]
): Promise<'restore' | 'reset' | 'quit'> => {
  const hasBackups = backups.length > 0;
  const latestLabel = hasBackups ? backups[0].createdAt.toLocaleString() : '';

  const buttons = hasBackups
    ? [`Restore Backup (${latestLabel})`, 'Start Fresh (Reset Database)', 'Quit']
    : ['Start Fresh (Reset Database)', 'Quit'];

  const detail = [
    'Nora could not open its local database. This usually happens after an unexpected shutdown, power loss, or concurrent access.',
    '',
    'Your music files on disk are completely safe and have not been modified.',
    hasBackups
      ? `A backup from ${latestLabel} is available. Choosing "Restore Backup" or "Start Fresh" will archive the damaged database folder before proceeding.`
      : 'No automatic backups were found. Choosing "Start Fresh" will archive the damaged database folder and create a new database.',
    '',
    `Technical details: ${formatErrorMessage(error)}`
  ].join('\n');

  const { response } = await dialog.showMessageBox({
    type: 'error',
    title: 'Nora — Database Recovery',
    message: 'Nora could not open its local database',
    detail,
    buttons,
    defaultId: 0,
    cancelId: buttons.length - 1,
    noLink: true
  });

  if (hasBackups) {
    if (response === 0) return 'restore';
    if (response === 1) return 'reset';
    return 'quit';
  }
  return response === 0 ? 'reset' : 'quit';
};

const promptBackupRestoreFailed = async (): Promise<'reset' | 'quit'> => {
  const { response } = await dialog.showMessageBox({
    type: 'error',
    title: 'Nora — Backup Restore Failed',
    message: 'Unable to restore from available backups',
    detail:
      'All available database backups failed to restore. You can start fresh with a new database (your music files on disk remain untouched) or quit Nora.',
    buttons: ['Start Fresh (Reset Database)', 'Quit'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  });

  return response === 0 ? 'reset' : 'quit';
};

const startFreshDatabase = async (): Promise<boolean> => {
  try {
    await fs.rm(DB_PATH, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    await initDatabase();
    return true;
  } catch (error) {
    logger.error('Failed to initialize a fresh database during recovery.', { error });
    await dialog.showMessageBox({
      type: 'error',
      title: 'Nora — Fatal Database Error',
      message: 'Failed to create a new database',
      detail: formatErrorMessage(error),
      buttons: ['Quit'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
    return false;
  }
};

/**
 * Initializes PGlite and presents a native recovery dialog if startup initialization fails. Returns
 * `true` when the database is ready, or `false` when the user chose to quit (or fatal error).
 */
const tryPruneOldCorruptArchives = async (): Promise<void> => {
  try {
    await pruneCorruptedDatabaseArchives(DB_PATH);
  } catch (error) {
    logger.warn('Failed to prune old corrupted database archives.', { error });
  }
};

export const initializeDatabaseWithRecovery = async (): Promise<boolean> => {
  logger.info('Starting up Nora', { APP_INFO: getAppInfo() });

  try {
    await initDatabase();
    await tryPruneOldCorruptArchives();
    await tryCreateStartupBackup();
    return true;
  } catch (error) {
    logger.error('Database failed to initialize on startup.', { error });
    // If PGlite failed before Electron finished booting, wait before opening native dialogs.
    await app.whenReady();
    const backups = await listDatabaseBackups().catch(() => [] as DatabaseBackupInfo[]);
    const choice = await promptRecoveryChoice(error, backups);

    if (choice === 'quit') return false;

    try {
      await archiveCorruptedDatabase(DB_PATH);
    } catch (archiveError) {
      logger.error('Failed to archive corrupted database directory.', { archiveError });
      await dialog.showMessageBox({
        type: 'error',
        title: 'Nora — Database Recovery Failed',
        message: 'Could not move the damaged database folder',
        detail: [
          'Make sure no other Nora process is still running and that you have write permission to your app data folder.',
          '',
          `Technical details: ${formatErrorMessage(archiveError)}`
        ].join('\n'),
        buttons: ['Quit'],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      });
      return false;
    }

    if (choice === 'restore') {
      const restored = await restoreFromBackups(backups);
      if (restored) {
        await tryPruneOldCorruptArchives();
        return true;
      }

      const fallback = await promptBackupRestoreFailed();
      if (fallback === 'quit') return false;
    }

    const startedFresh = await startFreshDatabase();
    if (startedFresh) {
      await tryPruneOldCorruptArchives();
    }
    return startedFresh;
  }
};
