import logger from '@main/logger';
// import favoritesPlaylistCoverImage from '../../renderer/src/assets/images/webp/favorites-playlist-icon.webp?asset';
// import historyPlaylistCoverImage from '../../renderer/src/assets/images/webp/history-playlist-icon.webp?asset';
import { eq } from 'drizzle-orm';
// import { artworks, artworksPlaylists, playlists } from './schema';

import { db } from './db';
import {
  playbackPreferences,
  playbackQueue,
  playbackSession,
  userEqualizerPreset,
  userKeyboardShortcuts,
  userSettings
} from './schema';

const isSettingsTableSeeded = async () => {
  const x = await db.$count(userSettings, eq(userSettings.id, 1));
  return x > 0;
};

const isKeyboardShortcutsSeeded = async () => {
  const x = await db.$count(userKeyboardShortcuts);
  return x > 0;
};

const isEqualizerPresetSeeded = async () => {
  const x = await db.$count(userEqualizerPreset);
  return x > 0;
};

export const seedDatabase = async () => {
  try {
    // # Seed the user_settings table
    const isSettingsSeeded = await isSettingsTableSeeded();
    if (!isSettingsSeeded) {
      // user_settings table has no entries, seed it with default values
      await db.insert(userSettings).values({ language: 'en' });
      logger.info('Seeded user_settings table with default values.');
    } else {
      logger.info('user_settings table already seeded. Skipping seeding process.');
    }

    // # Seed the user_keyboard_shortcuts table
    const isShortcutsSeeded = await isKeyboardShortcutsSeeded();
    if (!isShortcutsSeeded) {
      await db.insert(userKeyboardShortcuts).values({ shortcuts: {} });
      logger.info('Seeded user_keyboard_shortcuts table with default values.');
    } else {
      logger.info('user_keyboard_shortcuts table already seeded. Skipping seeding process.');
    }

    // # Seed the user_equalizer_preset table
    const isEqualizerSeeded = await isEqualizerPresetSeeded();
    if (!isEqualizerSeeded) {
      await db.insert(userEqualizerPreset).values({
        presetName: 'flat',
        frequencyBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        preAmpValue: 0,
        isEnabled: false
      });
      logger.info('Seeded user_equalizer_preset table with default values.');
    } else {
      logger.info('user_equalizer_preset table already seeded. Skipping seeding process.');
    }

    // # Seed playback_preferences, playback_session, and playback_queue singleton rows
    const prefsCount = await db.$count(playbackPreferences);
    if (prefsCount === 0) {
      await db.insert(playbackPreferences).values({});
      logger.info('Seeded playback_preferences table with default values.');
    }

    const sessionCount = await db.$count(playbackSession);
    if (sessionCount === 0) {
      await db.insert(playbackSession).values({});
      logger.info('Seeded playback_session table with default values.');
    }

    const queueCount = await db.$count(playbackQueue);
    if (queueCount === 0) {
      await db.insert(playbackQueue).values({ songIds: [] });
      logger.info('Seeded playback_queue table with default values.');
    }

    // # Seed the playlists table
    // const isSeeded = await isDatabaseSeeded();
    // if (isSeeded) {
    //   return logger.info('Database already seeded. Skipping seeding process.');
    // }
    // await db.transaction(async (trx) => {
    //   // Seed playlists
    //   const [historyPlaylist, favoritesPlaylist] = await trx
    //     .insert(playlists)
    //     .values([{ name: 'History' }, { name: 'Favorites' }])
    //     .onConflictDoNothing()
    //     .returning();
    //   const [historyArtwork, favoritesArtwork] = await trx
    //     .insert(artworks)
    //     .values([
    //       { path: historyPlaylistCoverImage, source: 'LOCAL', width: 500, height: 500 },
    //       { path: favoritesPlaylistCoverImage, source: 'LOCAL', width: 500, height: 500 }
    //     ])
    //     .onConflictDoNothing()
    //     .returning();
    //   const data = await trx
    //     .insert(artworksPlaylists)
    //     .values([
    //       { artworkId: historyArtwork.id, playlistId: historyPlaylist.id },
    //       { artworkId: favoritesArtwork.id, playlistId: favoritesPlaylist.id }
    //     ])
    //     .onConflictDoNothing()
    //     .returning();
    //   logger.info('Seeded Playlists and ArtworksPlaylists:', { data });
    // });
  } catch (error) {
    logger.error('Error seeding database:', { error });
  }
};
