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
      preAmpValue: 0,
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
      preAmpValue: sql.placeholder('preAmpValue'),
      isEnabled: sql.placeholder('isEnabled')
    })
    .prepare('user_prefs_insert_equalizer_preset')
);

export const EQUALIZER_BAND_COUNT = 10;
export const EQUALIZER_MIN = -12;
export const EQUALIZER_MAX = 12;

export const normalizeEqualizerValue = (value: number): number => {
  const clamped = Math.min(EQUALIZER_MAX, Math.max(EQUALIZER_MIN, value));
  return Math.round(clamped * 10) / 10;
};

export interface EqualizerPresetPatch {
  presetName?: string;
  frequencyBands?: number[];
  preAmpValue?: number;
  isEnabled?: boolean;
}

export const normalizeEqualizerPresetPatch = (
  presetData: EqualizerPresetPatch
): EqualizerPresetPatch => {
  const normalized: EqualizerPresetPatch = {};

  if (presetData.presetName !== undefined) {
    normalized.presetName = presetData.presetName;
  }

  if (presetData.isEnabled !== undefined) {
    normalized.isEnabled = presetData.isEnabled;
  }

  if (presetData.frequencyBands !== undefined) {
    if (
      !Array.isArray(presetData.frequencyBands) ||
      presetData.frequencyBands.length !== EQUALIZER_BAND_COUNT ||
      !presetData.frequencyBands.every((band) => typeof band === 'number' && Number.isFinite(band))
    ) {
      throw new Error('Invalid equalizer preset payload: expected 10 finite band values');
    }
    normalized.frequencyBands = presetData.frequencyBands.map(normalizeEqualizerValue);
  }

  if (presetData.preAmpValue !== undefined) {
    if (typeof presetData.preAmpValue !== 'number' || !Number.isFinite(presetData.preAmpValue)) {
      throw new Error('Invalid equalizer preset payload: expected a finite pre-amp value');
    }
    normalized.preAmpValue = normalizeEqualizerValue(presetData.preAmpValue);
  }

  return normalized;
};

export const getUserEqualizerPreset = async () => {
  const preset = await getUserEqualizerPresetPrepared().execute();

  if (!preset) {
    const [inserted] = await insertDefaultEqualizerPresetPrepared().execute();
    return inserted;
  }

  return preset;
};

export const saveUserEqualizerPreset = async (presetData: EqualizerPresetPatch) => {
  const normalized = normalizeEqualizerPresetPatch(presetData);
  const existing = await getUserEqualizerPresetPrepared().execute();

  if (existing) {
    await db
      .update(userEqualizerPreset)
      .set({
        ...normalized,
        updatedAt: new Date()
      })
      .where(eq(userEqualizerPreset.id, existing.id));
  } else {
    await insertEqualizerPresetPrepared().execute({
      presetName: normalized.presetName || 'Default',
      frequencyBands: normalized.frequencyBands || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      preAmpValue: normalized.preAmpValue ?? 0,
      isEnabled: normalized.isEnabled || false
    });
  }
};
