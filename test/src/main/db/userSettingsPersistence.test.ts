import path from 'path';

import {
  DEFAULT_FILTERING_STATES,
  DEFAULT_LYRICS_EDITOR_SETTINGS,
  DEFAULT_SORTING_STATES,
  DEFAULT_UI_PREFERENCES
} from '@common/userSettingsDefaults';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { cube } from '@electric-sql/pglite/contrib/cube';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@db/db', () => ({
  db: {}
}));

vi.mock('@main/db/db', () => ({
  db: {}
}));

vi.mock('@main/logger', () => ({
  default: {
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    verbose: vi.fn()
  }
}));

import { relations, userKeyboardShortcuts, userSettings } from '@db/schema';
import { getUserSettings, saveUserSettings } from '@main/db/queries/settings';
import {
  getUserKeyboardShortcuts,
  saveUserKeyboardShortcuts
} from '@main/db/queries/userPreferences';

describe('User Settings & Keyboard Shortcuts PGlite Persistence', () => {
  let pg: PGlite;
  let testDb: ReturnType<typeof drizzle<typeof relations>>;
  let savedWindow: unknown;

  beforeAll(async () => {
    const globalScope = globalThis as unknown as Record<string, unknown>;
    savedWindow = globalScope.window;
    delete globalScope.window;

    pg = await PGlite.create('memory://', {
      extensions: { citext, cube, pg_trgm }
    });
    await pg.exec('CREATE EXTENSION IF NOT EXISTS citext;');
    await pg.exec('CREATE EXTENSION IF NOT EXISTS cube;');
    await pg.exec('CREATE EXTENSION IF NOT EXISTS pg_trgm;');

    testDb = drizzle({ client: pg, relations }) as unknown as ReturnType<
      typeof drizzle<typeof relations>
    >;
    await migrate(testDb as unknown as Parameters<typeof migrate>[0], {
      migrationsFolder: path.resolve(process.cwd(), 'resources/drizzle')
    });

    const dbModule = await import('@main/db/db');
    Object.assign(dbModule, { db: testDb });
    const dbAliasModule = await import('@db/db');
    Object.assign(dbAliasModule, { db: testDb });
  });

  afterAll(async () => {
    await pg?.close();
    if (savedWindow !== undefined) {
      (globalThis as unknown as Record<string, unknown>).window = savedWindow;
    }
  });

  beforeEach(async () => {
    await pg.exec(
      'TRUNCATE TABLE user_settings, user_keyboard_shortcuts RESTART IDENTITY CASCADE;'
    );
    await testDb.insert(userSettings).values({ language: 'en' });
    await testDb.insert(userKeyboardShortcuts).values({ shortcuts: {} });
  });

  it('returns seeded default uiPreferences, sortingStates, filteringStates, and lyricsEditorSettings', async () => {
    const settings = await getUserSettings();

    expect(settings.uiPreferences).toEqual(DEFAULT_UI_PREFERENCES);
    expect(settings.sortingStates).toEqual(DEFAULT_SORTING_STATES);
    expect(settings.filteringStates).toEqual(DEFAULT_FILTERING_STATES);
    expect(settings.lyricsEditorSettings).toEqual(DEFAULT_LYRICS_EDITOR_SETTINGS);
  });

  it('merges partial JSONB updates without overwriting sibling keys', async () => {
    await saveUserSettings({
      uiPreferences: { isReducedMotion: true, seekbarScrollInterval: 10 }
    });
    await saveUserSettings({
      uiPreferences: { disableBackgroundArtworks: false }
    });
    await saveUserSettings({
      sortingStates: { songsPage: 'zToA', albumDetailPage: 'trackNoAscending' }
    });
    await saveUserSettings({
      lyricsEditorSettings: { offset: 1.5 }
    });

    const settings = await getUserSettings();

    expect(settings.uiPreferences.isReducedMotion).toBe(true);
    expect(settings.uiPreferences.seekbarScrollInterval).toBe(10);
    expect(settings.uiPreferences.disableBackgroundArtworks).toBe(false);
    expect(settings.uiPreferences.isSimilaritySearchEnabled).toBe(
      DEFAULT_UI_PREFERENCES.isSimilaritySearchEnabled
    );

    expect(settings.sortingStates.songsPage).toBe('zToA');
    expect(settings.sortingStates.albumDetailPage).toBe('trackNoAscending');
    expect(settings.sortingStates.albumsPage).toBe(DEFAULT_SORTING_STATES.albumsPage);

    expect(settings.lyricsEditorSettings.offset).toBe(1.5);
    expect(settings.lyricsEditorSettings.editNextAndCurrentStartAndEndTagsAutomatically).toBe(
      DEFAULT_LYRICS_EDITOR_SETTINGS.editNextAndCurrentStartAndEndTagsAutomatically
    );

    await saveUserSettings({
      sortingStates: { perItem: { 'playlist:1': 'aToZ', favorites: 'addedOrder' } }
    });
    await saveUserSettings({
      sortingStates: { perItem: { 'playlist:2': 'zToA' } }
    });
    await saveUserSettings({
      filteringStates: { songsPage: 'blacklistedSongs', perItem: { 'playlist:1': 'favorites' } }
    });
    await saveUserSettings({
      filteringStates: { perItem: { 'genre:5': 'notBlacklistedSongs' } }
    });

    const settings2 = await getUserSettings();
    expect(settings2.sortingStates.perItem).toEqual({
      'playlist:1': 'aToZ',
      favorites: 'addedOrder',
      'playlist:2': 'zToA'
    });
    expect(settings2.filteringStates.songsPage).toBe('blacklistedSongs');
    expect(settings2.filteringStates.artistsPage).toBe(DEFAULT_FILTERING_STATES.artistsPage);
    expect(settings2.filteringStates.perItem).toEqual({
      'playlist:1': 'favorites',
      'genre:5': 'notBlacklistedSongs'
    });
  });

  it('persists and resets action-ID keyboard shortcut overrides', async () => {
    await saveUserKeyboardShortcuts({
      playPause: ['K'],
      goToSearch: ['Ctrl', 'K']
    });

    const saved = await getUserKeyboardShortcuts();
    expect(saved.shortcuts).toEqual({
      playPause: ['K'],
      goToSearch: ['Ctrl', 'K']
    });

    await saveUserKeyboardShortcuts({});
    const reset = await getUserKeyboardShortcuts();
    expect(reset.shortcuts).toEqual({});
  });
});
