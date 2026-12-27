import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  showMessageBox: vi.fn(),
  initDatabase: vi.fn(),
  getPGliteInstance: vi.fn(),
  createDatabaseBackup: vi.fn(),
  listDatabaseBackups: vi.fn(),
  archiveCorruptedDatabase: vi.fn(),
  pruneCorruptedDatabaseArchives: vi.fn(),
  dbPath: ''
}));

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => os.tmpdir()),
    getVersion: vi.fn(() => '4.0.0-alpha.10'),
    isPackaged: false,
    whenReady: vi.fn(() => Promise.resolve())
  },
  dialog: {
    showMessageBox: mocks.showMessageBox
  }
}));

vi.mock('@main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

vi.mock('@main/db/db', () => ({
  get DB_PATH() {
    return mocks.dbPath;
  },
  initDatabase: mocks.initDatabase,
  getPGliteInstance: mocks.getPGliteInstance
}));

vi.mock('@main/db/backup', () => ({
  createDatabaseBackup: mocks.createDatabaseBackup,
  listDatabaseBackups: mocks.listDatabaseBackups,
  archiveCorruptedDatabase: mocks.archiveCorruptedDatabase,
  pruneCorruptedDatabaseArchives: mocks.pruneCorruptedDatabaseArchives
}));

import { initializeDatabaseWithRecovery } from '@main/db/recovery';

describe('initializeDatabaseWithRecovery', () => {
  let tempDir: string;
  let backup1Path: string;
  let backup2Path: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nora-recovery-test-'));
    mocks.dbPath = path.join(tempDir, 'nora.pglite.db');
    backup1Path = path.join(tempDir, 'backup-newest.tar.gz');
    backup2Path = path.join(tempDir, 'backup-older.tar.gz');
    await fs.writeFile(backup1Path, Buffer.from([1, 2, 3]));
    await fs.writeFile(backup2Path, Buffer.from([4, 5, 6]));

    mocks.getPGliteInstance.mockReturnValue({ closed: false });
    mocks.createDatabaseBackup.mockResolvedValue(null);
    mocks.archiveCorruptedDatabase.mockResolvedValue(`${mocks.dbPath}.corrupt-test`);
    mocks.pruneCorruptedDatabaseArchives.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('triggers startup backup and skips dialog when database initializes cleanly', async () => {
    mocks.initDatabase.mockResolvedValueOnce(undefined);

    const ready = await initializeDatabaseWithRecovery();

    expect(ready).toBe(true);
    expect(mocks.createDatabaseBackup).toHaveBeenCalledTimes(1);
    expect(mocks.showMessageBox).not.toHaveBeenCalled();
  });

  it('still returns true when startup backup throws after healthy init', async () => {
    mocks.initDatabase.mockResolvedValueOnce(undefined);
    mocks.createDatabaseBackup.mockRejectedValueOnce(new Error('disk full'));

    const ready = await initializeDatabaseWithRecovery();

    expect(ready).toBe(true);
  });

  it('archives corrupted DB and restores from newest backup when user selects Restore Backup', async () => {
    mocks.initDatabase
      .mockRejectedValueOnce(new Error('could not locate a valid checkpoint record'))
      .mockResolvedValueOnce(undefined);
    mocks.listDatabaseBackups.mockResolvedValueOnce([
      {
        fileName: 'backup-newest.tar.gz',
        filePath: backup1Path,
        createdAt: new Date('2026-12-23T12:00:00.000Z'),
        sizeBytes: 3
      }
    ]);
    mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });

    const ready = await initializeDatabaseWithRecovery();

    expect(ready).toBe(true);
    expect(mocks.archiveCorruptedDatabase).toHaveBeenCalledWith(mocks.dbPath);
    expect(mocks.initDatabase).toHaveBeenCalledTimes(2);
    const restoreCallArg = mocks.initDatabase.mock.calls[1][0] as { loadDataDir: Blob };
    expect(restoreCallArg.loadDataDir).toBeInstanceOf(Blob);
    expect(restoreCallArg.loadDataDir.size).toBe(3);
  });

  it('falls back to older backup when newest backup fails to restore', async () => {
    mocks.initDatabase
      .mockRejectedValueOnce(new Error('corrupt'))
      .mockRejectedValueOnce(new Error('bad archive'))
      .mockResolvedValueOnce(undefined);
    mocks.listDatabaseBackups.mockResolvedValueOnce([
      {
        fileName: 'backup-newest.tar.gz',
        filePath: backup1Path,
        createdAt: new Date('2026-12-23T12:00:00.000Z'),
        sizeBytes: 3
      },
      {
        fileName: 'backup-older.tar.gz',
        filePath: backup2Path,
        createdAt: new Date('2026-12-22T12:00:00.000Z'),
        sizeBytes: 3
      }
    ]);
    mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });

    const ready = await initializeDatabaseWithRecovery();

    expect(ready).toBe(true);
    expect(mocks.initDatabase).toHaveBeenCalledTimes(3);
    const secondRestoreArg = mocks.initDatabase.mock.calls[2][0] as { loadDataDir: Blob };
    expect(Buffer.from(await secondRestoreArg.loadDataDir.arrayBuffer())).toEqual(
      Buffer.from([4, 5, 6])
    );
  });

  it('archives corrupted DB and initializes a fresh database when user selects Start Fresh', async () => {
    mocks.initDatabase.mockRejectedValueOnce(new Error('corrupt')).mockResolvedValueOnce(undefined);
    mocks.listDatabaseBackups.mockResolvedValueOnce([]);
    mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });

    const ready = await initializeDatabaseWithRecovery();

    expect(ready).toBe(true);
    expect(mocks.archiveCorruptedDatabase).toHaveBeenCalledWith(mocks.dbPath);
    expect(mocks.pruneCorruptedDatabaseArchives).toHaveBeenCalledWith(mocks.dbPath);
    expect(mocks.initDatabase).toHaveBeenNthCalledWith(2);
  });

  it('does not prune corrupt archives when fresh recovery fails', async () => {
    mocks.initDatabase
      .mockRejectedValueOnce(new Error('corrupt'))
      .mockRejectedValueOnce(new Error('migration failed'));
    mocks.listDatabaseBackups.mockResolvedValueOnce([]);
    mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });

    const ready = await initializeDatabaseWithRecovery();

    expect(ready).toBe(false);
    expect(mocks.archiveCorruptedDatabase).toHaveBeenCalledWith(mocks.dbPath);
    expect(mocks.pruneCorruptedDatabaseArchives).not.toHaveBeenCalled();
  });

  it('returns false without modifying DB when user selects Quit', async () => {
    mocks.initDatabase.mockRejectedValueOnce(new Error('corrupt'));
    mocks.listDatabaseBackups.mockResolvedValueOnce([
      {
        fileName: 'backup-newest.tar.gz',
        filePath: backup1Path,
        createdAt: new Date('2026-12-23T12:00:00.000Z'),
        sizeBytes: 3
      }
    ]);
    mocks.showMessageBox.mockResolvedValueOnce({ response: 2 });

    const ready = await initializeDatabaseWithRecovery();

    expect(ready).toBe(false);
    expect(mocks.archiveCorruptedDatabase).not.toHaveBeenCalled();
  });

  it('offers Start Fresh when all backups fail to restore', async () => {
    mocks.initDatabase
      .mockRejectedValueOnce(new Error('corrupt'))
      .mockRejectedValueOnce(new Error('bad backup'))
      .mockResolvedValueOnce(undefined);
    mocks.listDatabaseBackups.mockResolvedValueOnce([
      {
        fileName: 'backup-newest.tar.gz',
        filePath: backup1Path,
        createdAt: new Date('2026-12-23T12:00:00.000Z'),
        sizeBytes: 3
      }
    ]);
    mocks.showMessageBox
      .mockResolvedValueOnce({ response: 0 }) // Restore Backup
      .mockResolvedValueOnce({ response: 0 }); // Start Fresh fallback

    const ready = await initializeDatabaseWithRecovery();

    expect(ready).toBe(true);
    expect(mocks.showMessageBox).toHaveBeenCalledTimes(2);
    expect(mocks.initDatabase).toHaveBeenNthCalledWith(3);
  });
});
