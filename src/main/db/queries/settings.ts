import {
  DEFAULT_FILTERING_STATES,
  DEFAULT_LYRICS_EDITOR_SETTINGS,
  DEFAULT_SORTING_STATES,
  DEFAULT_UI_PREFERENCES
} from '@common/userSettingsDefaults';

import { db } from '../db';
import { createPreparedQuery } from '../prepared';
import { userSettings } from '../schema';

const getUserSettingsPrepared = createPreparedQuery((client) =>
  client.query.userSettings.findFirst().prepare('settings_get_user_settings')
);

const buildGetSettingsJsonFields = (client: DB | DBTransaction) =>
  client.query.userSettings.findFirst({
    columns: {
      uiPreferences: true,
      sortingStates: true,
      filteringStates: true,
      lyricsEditorSettings: true
    }
  });

const getSettingsJsonFieldsPrepared = createPreparedQuery((client) =>
  buildGetSettingsJsonFields(client).prepare('settings_get_json_fields')
);

export const getUserSettings = async () => {
  const settings = await getUserSettingsPrepared().execute();

  if (!settings) throw new Error('User settings not found');

  return {
    ...settings,
    uiPreferences: {
      ...DEFAULT_UI_PREFERENCES,
      ...(settings.uiPreferences ?? {})
    },
    sortingStates: {
      ...DEFAULT_SORTING_STATES,
      ...(settings.sortingStates ?? {})
    },
    filteringStates: {
      ...DEFAULT_FILTERING_STATES,
      ...(settings.filteringStates ?? {})
    },
    lyricsEditorSettings: {
      ...DEFAULT_LYRICS_EDITOR_SETTINGS,
      ...(settings.lyricsEditorSettings ?? {})
    }
  };
};

export const saveUserSettings = async (
  settings: UserSettingsUpdate,
  trx: DB | DBTransaction = db
) => {
  const { uiPreferences, sortingStates, filteringStates, lyricsEditorSettings, ...scalarSettings } =
    settings;
  const updatePayload: Partial<typeof userSettings.$inferInsert> = {
    ...scalarSettings,
    updatedAt: new Date()
  };

  if (uiPreferences || sortingStates || filteringStates || lyricsEditorSettings) {
    const current =
      trx === db
        ? await getSettingsJsonFieldsPrepared().execute()
        : await buildGetSettingsJsonFields(trx);

    if (uiPreferences) {
      updatePayload.uiPreferences = {
        ...DEFAULT_UI_PREFERENCES,
        ...(current?.uiPreferences ?? {}),
        ...uiPreferences
      };
    }

    if (sortingStates) {
      const mergedPerItem =
        current?.sortingStates?.perItem || sortingStates.perItem
          ? {
              ...(current?.sortingStates?.perItem ?? {}),
              ...(sortingStates.perItem ?? {})
            }
          : undefined;

      updatePayload.sortingStates = {
        ...DEFAULT_SORTING_STATES,
        ...(current?.sortingStates ?? {}),
        ...sortingStates,
        ...(mergedPerItem ? { perItem: mergedPerItem } : {})
      };
    }

    if (filteringStates) {
      const mergedPerItem =
        current?.filteringStates?.perItem || filteringStates.perItem
          ? {
              ...(current?.filteringStates?.perItem ?? {}),
              ...(filteringStates.perItem ?? {})
            }
          : undefined;

      updatePayload.filteringStates = {
        ...DEFAULT_FILTERING_STATES,
        ...(current?.filteringStates ?? {}),
        ...filteringStates,
        ...(mergedPerItem ? { perItem: mergedPerItem } : {})
      };
    }

    if (lyricsEditorSettings) {
      updatePayload.lyricsEditorSettings = {
        ...DEFAULT_LYRICS_EDITOR_SETTINGS,
        ...(current?.lyricsEditorSettings ?? {}),
        ...lyricsEditorSettings
      };
    }
  }

  await trx.update(userSettings).set(updatePayload);
};
