import path from 'path';

import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { cube } from '@electric-sql/pglite/contrib/cube';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  db: {} as Record<string, unknown>,
  generation: 1
}));

vi.mock('@db/db', () => ({
  get db() {
    return state.db;
  },
  getDatabaseGeneration: () => state.generation
}));

vi.mock('@main/db/db', () => ({
  get db() {
    return state.db;
  },
  getDatabaseGeneration: () => state.generation
}));

vi.mock('@main/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    verbose: vi.fn()
  }
}));

import { relations, songs } from '@db/schema';
import {
  addIgnoredDuplicate,
  getIgnoredDuplicatesForGroup,
  removeIgnoredDuplicate
} from '@main/db/queries/ignoredItems';
import { getDatabaseMetrics } from '@main/db/queries/other';
import { searchForAvailableResults, searchSongsByName } from '@main/db/queries/search';
import { getSongById, isSongWithPathAvailable, removeSongById } from '@main/db/queries/songs';

describe('Prepared Drizzle queries integration (PGlite)', () => {
  let pg: PGlite;
  let testDb: ReturnType<typeof drizzle<typeof relations>>;
  let savedWindow: unknown;
  let songAId: number;
  let songBId: number;

  beforeAll(async () => {
    const globalScope = globalThis as unknown as Record<string, unknown>;
    savedWindow = globalScope.window;
    delete globalScope.window;

    pg = await PGlite.create('memory://', { extensions: { pg_trgm, citext, cube } });
    await pg.exec('CREATE EXTENSION IF NOT EXISTS citext;');
    await pg.exec('CREATE EXTENSION IF NOT EXISTS pg_trgm;');
    await pg.exec('CREATE EXTENSION IF NOT EXISTS cube;');

    testDb = drizzle({ client: pg, relations });
    const migrationsFolder = path.resolve(process.cwd(), 'resources/drizzle');
    await migrate(testDb, { migrationsFolder });

    state.db = testDb as unknown as Record<string, unknown>;

    const inserted = await testDb
      .insert(songs)
      .values([
        {
          title: 'Starlight Echo',
          path: '/music/starlight-echo.mp3',
          duration: 210,
          fileCreatedAt: new Date(),
          fileModifiedAt: new Date()
        },
        {
          title: 'Midnight Drift',
          path: '/music/midnight-drift.mp3',
          duration: 185,
          fileCreatedAt: new Date(),
          fileModifiedAt: new Date()
        }
      ])
      .returning({ id: songs.id });

    songAId = inserted[0].id;
    songBId = inserted[1].id;
  });

  afterAll(async () => {
    await pg?.close();
    if (savedWindow !== undefined) {
      (globalThis as unknown as Record<string, unknown>).window = savedWindow;
    }
  });

  it('executes prepared search autocomplete and similarity/alpha RQB queries', async () => {
    const autocomplete = await searchForAvailableResults('Starlight', 5);
    expect(autocomplete).toContain('Starlight Echo');

    const simResults = await searchSongsByName({
      keyword: 'Starlight',
      isSimilaritySearchEnabled: true
    });
    expect(simResults.some((s) => s.title === 'Starlight Echo')).toBe(true);

    const alphaResults = await searchSongsByName({
      keyword: 'Starlight',
      isSimilaritySearchEnabled: false
    });
    expect(alphaResults.some((s) => s.title === 'Starlight Echo')).toBe(true);
  });

  it('executes prepared metrics counts and single-song lookups', async () => {
    const metrics = await getDatabaseMetrics();
    expect(metrics.songCount).toBe(2);

    expect(await isSongWithPathAvailable('/music/starlight-echo.mp3')).toBe(true);
    expect(await isSongWithPathAvailable('/music/does-not-exist.mp3')).toBe(false);

    const song = await getSongById(songAId);
    expect(song?.title).toBe('Starlight Echo');
  });

  it('removes only the matching duplicate group when calling removeIgnoredDuplicate', async () => {
    await addIgnoredDuplicate('group-alpha', songAId);
    await addIgnoredDuplicate('group-beta', songAId);

    await removeIgnoredDuplicate('group-alpha', songAId);

    const alpha = await getIgnoredDuplicatesForGroup('group-alpha');
    const beta = await getIgnoredDuplicatesForGroup('group-beta');
    expect(alpha).toHaveLength(0);
    expect(beta).toHaveLength(1);
    expect(beta[0].songId).toBe(songAId);
  });

  it('executes prepared delete and invalidates cache cleanly on generation bump', async () => {
    await removeSongById(songBId);
    expect(await isSongWithPathAvailable('/music/midnight-drift.mp3')).toBe(false);

    state.generation += 1;
    expect(await isSongWithPathAvailable('/music/starlight-echo.mp3')).toBe(true);
  });
});
