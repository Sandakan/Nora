import { existsSync } from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import {
  archiveCorruptedDatabase,
  BACKUP_COOLDOWN_MS,
  BACKUP_FILE_PREFIX,
  BACKUP_FILE_SUFFIX,
  createDatabaseBackup,
  formatBackupTimestamp,
  listDatabaseBackups,
  parseBackupTimestamp,
  pruneCorruptedDatabaseArchives,
  shouldCreateBackup
} from '@main/db/backup';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

const createMockPGlite = (
  payload: Uint8Array | null = new Uint8Array([1, 2, 3, 4]),
  closed = false
) => ({
  closed,
  dumpDataDir: vi.fn(async () => new Blob(payload ? [payload] : [], { type: 'application/gzip' }))
});

describe('backup', () => {
  let tempDir: string;
  let backupsDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nora-backup-test-'));
    backupsDir = path.join(tempDir, 'db_backups');
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('timestamps', () => {
    it('round-trips formatted timestamps accurately', () => {
      const date = new Date('2026-12-24T15:16:17.456Z');
      const formatted = formatBackupTimestamp(date);
      expect(formatted).toBe('2026-12-24T15-16-17-456Z');
      expect(parseBackupTimestamp(formatted)?.toISOString()).toBe(date.toISOString());
    });

    it('returns null for malformed timestamp strings', () => {
      expect(parseBackupTimestamp('not-a-timestamp')).toBeNull();
    });
  });

  describe('createDatabaseBackup & listDatabaseBackups', () => {
    it('writes a backup atomically and leaves no .tmp file behind', async () => {
      const pglite = createMockPGlite(new Uint8Array([31, 139, 8, 0]));
      const now = new Date('2026-12-24T10:00:00.000Z');

      const result = await createDatabaseBackup(pglite, { backupsDir, now });

      expect(result).not.toBeNull();
      expect(pglite.dumpDataDir).toHaveBeenCalledWith('gzip', true);

      const files = await fs.readdir(backupsDir);
      expect(files).toEqual([
        `${BACKUP_FILE_PREFIX}${formatBackupTimestamp(now)}${BACKUP_FILE_SUFFIX}`
      ]);

      const backups = await listDatabaseBackups(backupsDir);
      expect(backups).toHaveLength(1);
      expect(backups[0].sizeBytes).toBe(4);
      expect(backups[0].createdAt.toISOString()).toBe(now.toISOString());
    });

    it('skips backup when pglite is null or closed', async () => {
      expect(await createDatabaseBackup(null, { backupsDir })).toBeNull();
      expect(
        await createDatabaseBackup(createMockPGlite(new Uint8Array([1]), true), { backupsDir })
      ).toBeNull();
    });

    it('enforces cooldown unless force is true', async () => {
      const pglite = createMockPGlite();
      const firstTime = new Date('2026-12-24T10:00:00.000Z');
      const withinCooldown = new Date(firstTime.getTime() + BACKUP_COOLDOWN_MS - 1000);
      const afterForcedCooldown = new Date(withinCooldown.getTime() + BACKUP_COOLDOWN_MS);

      await createDatabaseBackup(pglite, { backupsDir, now: firstTime });

      expect(
        await shouldCreateBackup(backupsDir, BACKUP_COOLDOWN_MS, withinCooldown.getTime())
      ).toBe(false);
      expect(await createDatabaseBackup(pglite, { backupsDir, now: withinCooldown })).toBeNull();

      const forced = await createDatabaseBackup(pglite, {
        backupsDir,
        now: withinCooldown,
        force: true
      });
      expect(forced).not.toBeNull();

      expect(
        await shouldCreateBackup(backupsDir, BACKUP_COOLDOWN_MS, afterForcedCooldown.getTime())
      ).toBe(true);
      const dueBackup = await createDatabaseBackup(pglite, {
        backupsDir,
        now: afterForcedCooldown
      });
      expect(dueBackup).not.toBeNull();
    });

    it('retains only the latest maxBackups archives', async () => {
      const pglite = createMockPGlite();
      const baseMs = new Date('2026-12-20T00:00:00.000Z').getTime();

      for (let i = 0; i < 5; i++) {
        await createDatabaseBackup(pglite, {
          backupsDir,
          force: true,
          maxBackups: 3,
          now: new Date(baseMs + i * 3600_000)
        });
      }

      const remaining = await listDatabaseBackups(backupsDir);
      expect(remaining).toHaveLength(3);
      expect(remaining[0].createdAt.getTime()).toBe(baseMs + 4 * 3600_000);
      expect(remaining[2].createdAt.getTime()).toBe(baseMs + 2 * 3600_000);
    });

    it('throws and cleans up temp file when dumpDataDir returns empty bytes', async () => {
      const emptyPglite = createMockPGlite(new Uint8Array([]));

      await expect(createDatabaseBackup(emptyPglite, { backupsDir })).rejects.toThrow(
        'empty archive'
      );

      const files = await fs.readdir(backupsDir);
      expect(files).toHaveLength(0);
    });

    it('ignores zero-byte and unrelated files when listing backups', async () => {
      await fs.mkdir(backupsDir, { recursive: true });
      await fs.writeFile(path.join(backupsDir, 'random.txt'), 'hello');
      await fs.writeFile(
        path.join(backupsDir, `${BACKUP_FILE_PREFIX}2026-12-24T10-00-00-000Z${BACKUP_FILE_SUFFIX}`),
        ''
      );
      await fs.writeFile(
        path.join(backupsDir, `${BACKUP_FILE_PREFIX}2026-12-24T11-00-00-000Z${BACKUP_FILE_SUFFIX}`),
        Buffer.from([1, 2, 3])
      );

      const backups = await listDatabaseBackups(backupsDir);
      expect(backups).toHaveLength(1);
      expect(backups[0].createdAt.toISOString()).toBe('2026-12-24T11:00:00.000Z');
    });
  });

  describe('archiveCorruptedDatabase', () => {
    it('returns null when the database directory does not exist', async () => {
      const missingPath = path.join(tempDir, 'nora.pglite.db');
      expect(await archiveCorruptedDatabase(missingPath)).toBeNull();
    });

    it('preserves all archives across repeated failures until pruneCorruptedDatabaseArchives runs', async () => {
      const dbPath = path.join(tempDir, 'nora.pglite.db');
      const baseMs = new Date('2026-12-20T00:00:00.000Z').getTime();

      for (let i = 0; i < 4; i++) {
        await fs.mkdir(dbPath, { recursive: true });
        await fs.writeFile(path.join(dbPath, 'marker.txt'), `attempt-${i}`);
        const archived = await archiveCorruptedDatabase(dbPath, {
          now: new Date(baseMs + i * 60_000)
        });
        expect(archived).not.toBeNull();
        expect(existsSync(dbPath)).toBe(false);
      }

      const beforePrune = (await fs.readdir(tempDir)).filter((name) =>
        name.startsWith('nora.pglite.db.corrupt-')
      );
      expect(beforePrune).toHaveLength(4);

      await pruneCorruptedDatabaseArchives(dbPath, 2);

      const entries = (await fs.readdir(tempDir)).filter((name) =>
        name.startsWith('nora.pglite.db.corrupt-')
      );
      expect(entries).toHaveLength(2);
      expect(entries.sort()).toEqual([
        `nora.pglite.db.corrupt-${formatBackupTimestamp(new Date(baseMs + 2 * 60_000))}`,
        `nora.pglite.db.corrupt-${formatBackupTimestamp(new Date(baseMs + 3 * 60_000))}`
      ]);
    });

    it('falls back to copy + remove when fs.rename fails with EPERM', async () => {
      const dbPath = path.join(tempDir, 'nora.pglite.db');
      await fs.mkdir(path.join(dbPath, 'pg_wal'), { recursive: true });
      await fs.writeFile(path.join(dbPath, 'pg_wal', 'segment'), 'corrupt-wal');

      const epermError = Object.assign(new Error('EPERM: operation not permitted'), {
        code: 'EPERM'
      });
      const renameSpy = vi.spyOn(fs, 'rename').mockRejectedValueOnce(epermError);

      try {
        const archived = await archiveCorruptedDatabase(dbPath, {
          now: new Date('2026-12-24T18:53:35.880Z')
        });
        expect(archived).not.toBeNull();
        expect(existsSync(dbPath)).toBe(false);
        expect(await fs.readFile(path.join(archived!, 'pg_wal', 'segment'), 'utf8')).toBe(
          'corrupt-wal'
        );
      } finally {
        renameSpy.mockRestore();
      }
    });
  });
});
