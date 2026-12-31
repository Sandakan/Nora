import { existsSync, mkdirSync, readdirSync } from 'fs';
import path from 'path';

import { relations } from '@db/schema';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { cube } from '@electric-sql/pglite/contrib/cube';
// PostgreSQL Database extensions
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import logger from '@main/logger';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { app } from 'electron';

import logMemoryCheckpoint from '../utils/memoryProfiler';
import { recordStartupPhase } from '../utils/startupProfiler';
import { seedDatabase } from './seed';

export const DB_NAME = 'nora.pglite.db';
export const DB_PATH = path.join(app.getPath('userData'), DB_NAME);

const POSTGRESQL_CONF = [
  'shared_buffers = 16MB',
  'work_mem = 2MB',
  'temp_buffers = 2MB',
  'maintenance_work_mem = 8MB'
];

export interface InitDatabaseOptions {
  loadDataDir?: Blob | File;
}

const getMigrationsFolder = () => {
  const appPath = typeof app?.getAppPath === 'function' ? app.getAppPath() : process.cwd();
  const resourcesPath = process.resourcesPath;

  const rawCandidates: (string | undefined)[] = [
    resourcesPath
      ? path.resolve(resourcesPath, 'app.asar.unpacked', 'resources', 'drizzle')
      : undefined,
    appPath
      ? path.resolve(
          appPath.replace(/app\.asar[/\\]?$/, 'app.asar.unpacked'),
          'resources',
          'drizzle'
        )
      : undefined,
    resourcesPath ? path.resolve(resourcesPath, 'resources', 'drizzle') : undefined,
    resourcesPath ? path.resolve(resourcesPath, 'drizzle') : undefined,
    appPath ? path.resolve(appPath, 'resources', 'drizzle') : undefined,
    typeof import.meta.dirname === 'string'
      ? path.resolve(import.meta.dirname, '../../../resources/drizzle')
      : undefined,
    typeof import.meta.dirname === 'string'
      ? path.resolve(import.meta.dirname, '../../resources/drizzle')
      : undefined
  ];

  const candidates = Array.from(new Set(rawCandidates.filter((c): c is string => Boolean(c))));

  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      const hasV3Migrations = readdirSync(candidate, { withFileTypes: true }).some(
        (entry) =>
          entry.isDirectory() && existsSync(path.join(candidate, entry.name, 'migration.sql'))
      );
      if (hasV3Migrations) {
        logger.info(`Migrations folder resolved to: ${candidate}`);
        return candidate;
      }
    } catch {
      // Ignore unreadable candidates and continue checking
    }
  }

  const errorMsg = `Failed to locate drizzle migrations directory (no migration subfolders with migration.sql found)! Checked paths:\n${candidates.map((c) => ` - ${c}`).join('\n')}`;
  logger.error(errorMsg);
  throw new Error(errorMsg);
};

function createDrizzleInstance(client: PGlite) {
  return drizzle({
    client,
    relations
  });
}

export type DrizzleDatabase = ReturnType<typeof createDrizzleInstance>;

let pgliteInstance: PGlite | null = null;
let drizzleInstance: DrizzleDatabase | null = null;
let databaseGeneration = 0;

export const getDatabaseGeneration = (): number => databaseGeneration;

function requireDrizzleInstance(): DrizzleDatabase {
  if (!drizzleInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return drizzleInstance;
}

export const isDatabaseInitialized = (): boolean =>
  Boolean(pgliteInstance && !pgliteInstance.closed && drizzleInstance);

export const getPGliteInstance = (): PGlite => {
  if (!pgliteInstance || pgliteInstance.closed) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return pgliteInstance;
};

/**
 * Lazy proxy delegating to the active Drizzle instance so existing module imports remain unchanged
 * while deferring PGlite initialization until after the single-instance lock is acquired.
 */
export const db: DrizzleDatabase = new Proxy({} as DrizzleDatabase, {
  get(_target, prop) {
    const instance = requireDrizzleInstance();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
  has(_target, prop) {
    return drizzleInstance ? prop in drizzleInstance : false;
  },
  ownKeys() {
    return drizzleInstance ? Reflect.ownKeys(drizzleInstance) : [];
  },
  getOwnPropertyDescriptor(_target, prop) {
    if (!drizzleInstance) return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(drizzleInstance, prop);
    return descriptor ? { ...descriptor, configurable: true } : undefined;
  }
});

export const initDatabase = async (options?: InitDatabaseOptions): Promise<void> => {
  if (isDatabaseInitialized()) return;

  const migrationsFolder = getMigrationsFolder();
  mkdirSync(DB_PATH, { recursive: true });

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  const pgliteStart = performance.now();
  const instance = await PGlite.create(DB_PATH, {
    debug: isDev ? 1 : 0,
    extensions: { pg_trgm, citext, cube },
    postgresqlconf: POSTGRESQL_CONF,
    ...(options?.loadDataDir ? { loadDataDir: options.loadDataDir } : {})
  });
  recordStartupPhase('db.pgliteCreate', performance.now() - pgliteStart);

  pgliteInstance = instance;
  drizzleInstance = createDrizzleInstance(instance);
  databaseGeneration += 1;

  try {
    instance.onNotification((notification) => {
      logger.info('Database notification:', { notification });
    });

    const extensionsStart = performance.now();
    await instance.exec('CREATE EXTENSION IF NOT EXISTS citext;');
    await instance.exec('CREATE EXTENSION IF NOT EXISTS pg_trgm;');
    await instance.exec('CREATE EXTENSION IF NOT EXISTS cube;');
    recordStartupPhase('db.extensions', performance.now() - extensionsStart);

    const migrationsStart = performance.now();
    logger.info(`Applying database migrations from: ${migrationsFolder}`);
    await migrate(drizzleInstance, { migrationsFolder });
    logger.info('Database migrations applied successfully.');
    recordStartupPhase('db.migrations', performance.now() - migrationsStart);

    const seedStart = performance.now();
    await seedDatabase();
    recordStartupPhase('db.seed', performance.now() - seedStart);
    logMemoryCheckpoint('database-ready');
  } catch (error) {
    logger.error('Failed to initialize database after opening PGlite:', {
      error,
      migrationsFolder
    });
    await instance.close().catch(() => undefined);
    pgliteInstance = null;
    drizzleInstance = null;
    databaseGeneration += 1;
    throw error;
  }
};

export const checkpointDatabase = async (): Promise<void> => {
  if (!pgliteInstance || pgliteInstance.closed) return;

  try {
    await pgliteInstance.exec('CHECKPOINT;');
    logger.debug('Database checkpoint completed.');
  } catch (error) {
    logger.warn('Failed to execute database checkpoint.', { error });
  }
};

export const closeDatabaseInstance = async (): Promise<void> => {
  if (!pgliteInstance || pgliteInstance.closed) {
    pgliteInstance = null;
    drizzleInstance = null;
    logger.debug('Database instance already closed.');
    return;
  }

  const instanceToClose = pgliteInstance;
  pgliteInstance = null;
  drizzleInstance = null;
  databaseGeneration += 1;

  await instanceToClose.close();
  logger.debug('Database instance closed.');
};

export const nukeDatabase = async () => {
  try {
    logger.debug('Performing complete database reset...');

    // Drop everything - public schema AND drizzle schema
    await db.execute('DROP SCHEMA IF EXISTS public CASCADE;');
    await db.execute('DROP SCHEMA IF EXISTS drizzle CASCADE;');

    // Recreate public schema
    await db.execute('CREATE SCHEMA public;');
    await db.execute('GRANT ALL ON SCHEMA public TO public;');

    logger.debug('Database completely reset');
  } catch (error) {
    logger.error('Failed to reset database:', { error });
    throw error;
  }
};

export const exportDatabase = async () => {
  const client = getPGliteInstance();
  const initialSearchPath = (await client.query<{ search_path: string }>('SHOW SEARCH_PATH;'))
    .rows[0].search_path;

  logger.debug('Current database search_path:', { initialSearchPath });

  const clonedPg = await client.clone();

  const { pgDump } = await import('@electric-sql/pglite-tools/pg_dump');
  const dump = await pgDump({ pg: clonedPg as PGlite });

  const [, dumpTextPromise] = await Promise.allSettled([clonedPg.close(), dump.text()]);

  const sql = dumpTextPromise.status === 'fulfilled' ? dumpTextPromise.value : '';
  return sql;
};

/**
 * Imports a database by executing the provided SQL query.
 *
 * @param query - The SQL query or migration to execute.
 * @returns A promise that resolves to true when the import is successful.
 */
export const importDatabase = async (query: string) => {
  const client = getPGliteInstance();
  await client.exec(query);

  logger.info('Database imported successfully.');
  return true;
};
