import logger from '@main/logger';
import { recordPreparedQueryBuild } from '@main/utils/startupProfiler';

import * as dbModule from './db';
import type { DrizzleDatabase } from './db';

const readGeneration = (): number => {
  if (!Object.hasOwn(dbModule, 'getDatabaseGeneration')) return 0;
  const getter = dbModule.getDatabaseGeneration;
  return typeof getter === 'function' ? getter() : 0;
};

/**
 * Lazily constructs a Drizzle prepared query on first execution after `initDatabase()` and
 * automatically invalidates the cached statement if the DB is closed and re-initialized.
 *
 * When `getDatabaseGeneration` is unavailable or 0 (e.g. partial unit-test mocks), caching is
 * bypassed so mocks never leak across tests.
 */
export const createPreparedQuery = <T>(factory: (client: DrizzleDatabase) => T): (() => T) => {
  let cached: T | undefined;
  let cachedGeneration = -1;

  return (): T => {
    const generation = readGeneration();
    if (generation > 0 && cached !== undefined && cachedGeneration === generation) {
      return cached;
    }

    const buildStart = performance.now();
    const prepared = factory(dbModule.db);
    const durationMs = performance.now() - buildStart;

    if (generation > 0) {
      cached = prepared;
      cachedGeneration = generation;
      recordPreparedQueryBuild(durationMs);
      logger.debug('[PreparedQuery] built', {
        durationMs: Number(durationMs.toFixed(2)),
        generation
      });
    }
    return prepared;
  };
};
