import { eq, sql } from 'drizzle-orm';

import { db } from '../db';
import { createPreparedQuery } from '../prepared';
import { userEqualizerPreset, userKeyboardShortcuts } from '../schema';

// ============================================================================
// Keyboard Shortcuts Queries
// ============================================================================

const getUserKeyboardShortcutsPrepared = createPreparedQuery((client) =>
  client.query.userKeyboardShortcuts.findFirst().prepare('user_prefs_get_keyboard_shortcuts')
);

const updateUserKeyboardShortcutsPrepared = createPreparedQuery((client) =>
  client
    .update(userKeyboardShortcuts)
    .set({
      shortcuts: sql.placeholder('shortcuts'),
      updatedAt: sql.placeholder('updatedAt')
    })
    .where(eq(userKeyboardShortcuts.id, sql.placeholder('id')))
    .prepare('user_prefs_update_keyboard_shortcuts')
);

const insertUserKeyboardShortcutsPrepared = createPreparedQuery((client) =>
  client
    .insert(userKeyboardShortcuts)
    .values({
      shortcuts: sql.placeholder('shortcuts')
    })
    .prepare('user_prefs_insert_keyboard_shortcuts')
);

export const getUserKeyboardShortcuts = async () => {
  const shortcuts = await getUserKeyboardShortcutsPrepared().execute();

  if (!shortcuts) throw new Error('User keyboard shortcuts not found');

  return shortcuts;
};

export const saveUserKeyboardShortcuts = async (shortcuts: ShortcutOverrides) => {
  const existing = await getUserKeyboardShortcutsPrepared().execute();

  if (existing) {
    await updateUserKeyboardShortcutsPrepared().execute({
      shortcuts,
      updatedAt: new Date(),
      id: existing.id
    });
  } else {
    await insertUserKeyboardShortcutsPrepared().execute({ shortcuts });
  }
};

// ============================================================================
// Equalizer Preset Queries
// ============================================================================

const getUserEqualizerPresetPrepared = createPreparedQuery((client) =>
  client.query.userEqualizerPreset.findFirst().prepare('user_prefs_get_equalizer_preset')
);

const insertDefaultEqualizerPresetPrepared = createPreparedQuery((client) =>
  client
    .insert(userEqualizerPreset)
    .values({
      presetName: 'flat',
      frequencyBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      isEnabled: false
    })
    .returning()
    .prepare('user_prefs_insert_default_equalizer_preset')
);

const insertEqualizerPresetPrepared = createPreparedQuery((client) =>
  client
    .insert(userEqualizerPreset)
    .values({
      presetName: sql.placeholder('presetName'),
      frequencyBands: sql.placeholder('frequencyBands'),
      isEnabled: sql.placeholder('isEnabled')
    })
    .prepare('user_prefs_insert_equalizer_preset')
);

export const getUserEqualizerPreset = async () => {
  const preset = await getUserEqualizerPresetPrepared().execute();

  if (!preset) {
    const [inserted] = await insertDefaultEqualizerPresetPrepared().execute();
    return inserted;
  }

  return preset;
};

export const saveUserEqualizerPreset = async (presetData: {
  presetName?: string;
  frequencyBands?: number[];
  isEnabled?: boolean;
}) => {
  const existing = await getUserEqualizerPresetPrepared().execute();

  if (existing) {
    await db
      .update(userEqualizerPreset)
      .set({
        ...presetData,
        updatedAt: new Date()
      })
      .where(eq(userEqualizerPreset.id, existing.id));
  } else {
    await insertEqualizerPresetPrepared().execute({
      presetName: presetData.presetName || 'Default',
      frequencyBands: presetData.frequencyBands || [],
      isEnabled: presetData.isEnabled || false
    });
  }
};
