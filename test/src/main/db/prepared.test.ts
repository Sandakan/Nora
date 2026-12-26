import fs from 'fs/promises';
import path from 'path';

import { describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({
  generation: 0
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

describe('createPreparedQuery', () => {
  it('is lazy and does not invoke factory at definition time', async () => {
    const { createPreparedQuery } = await import('@db/prepared');
    const factory = vi.fn(() => ({ execute: vi.fn() }));

    createPreparedQuery(factory);

    expect(factory).not.toHaveBeenCalled();
  });

  it('caches within the same generation and invalidates when generation changes', async () => {
    vi.resetModules();
    vi.doMock('@db/db', () => ({
      db: { marker: 'mock-db' },
      getDatabaseGeneration: () => dbState.generation
    }));

    const { createPreparedQuery } = await import('@db/prepared');
    let counter = 0;
    const factory = vi.fn(() => ({ id: ++counter }));
    const getPrepared = createPreparedQuery(factory);

    // Generation 0 bypasses caching (partial test mock safety)
    dbState.generation = 0;
    expect(getPrepared().id).toBe(1);
    expect(getPrepared().id).toBe(2);
    expect(factory).toHaveBeenCalledTimes(2);

    // Generation 1 caches the prepared statement
    dbState.generation = 1;
    const firstGen1 = getPrepared();
    const secondGen1 = getPrepared();
    expect(firstGen1).toBe(secondGen1);
    expect(factory).toHaveBeenCalledTimes(3);

    // Generation 2 invalidates and rebuilds against the new DB instance
    dbState.generation = 2;
    const firstGen2 = getPrepared();
    expect(firstGen2).not.toBe(firstGen1);
    expect(firstGen2.id).toBe(4);
    expect(factory).toHaveBeenCalledTimes(4);

    vi.doUnmock('@db/db');
  });

  it('imports every module in src/main/db/queries without touching uninitialized db', async () => {
    vi.resetModules();
    const dbModule = await import('@db/db');
    expect(dbModule.isDatabaseInitialized()).toBe(false);

    const queriesDir = path.resolve(import.meta.dirname, '../../../../src/main/db/queries');
    const entries = await fs.readdir(queriesDir);
    const queryFiles = entries.filter((name) => name.endsWith('.ts')).sort();
    expect(queryFiles.length).toBeGreaterThanOrEqual(20);

    for (const file of queryFiles) {
      await expect(import(path.join(queriesDir, file))).resolves.toBeDefined();
    }
  });
});
