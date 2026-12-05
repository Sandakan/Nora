import {
  DEFAULT_LYRICS_EDITOR_SETTINGS,
  DEFAULT_SORTING_STATES,
  DEFAULT_UI_PREFERENCES
} from '@common/userSettingsDefaults';
import { queryClient } from '@renderer/index';
import { settingsQuery } from '@renderer/queries/settings';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';

export const getCachedUserSettings = (): UserSettings | undefined =>
  queryClient.getQueryData<UserSettings>(settingsQuery.all.queryKey);

export const getCachedUiPreferences = (): Preferences =>
  getCachedUserSettings()?.uiPreferences ?? DEFAULT_UI_PREFERENCES;

export const getCachedSortingStates = (): SortingStates =>
  getCachedUserSettings()?.sortingStates ?? DEFAULT_SORTING_STATES;

export const getCachedLyricsEditorSettings = (): LyricsEditorSettings =>
  getCachedUserSettings()?.lyricsEditorSettings ?? DEFAULT_LYRICS_EDITOR_SETTINGS;

const mergeSettingsPatch = (prev: UserSettings, patch: UserSettingsUpdate): UserSettings => {
  const { uiPreferences, sortingStates, lyricsEditorSettings, ...scalarPatch } = patch;
  return {
    ...prev,
    ...scalarPatch,
    uiPreferences: uiPreferences
      ? { ...DEFAULT_UI_PREFERENCES, ...prev.uiPreferences, ...uiPreferences }
      : prev.uiPreferences,
    sortingStates: sortingStates
      ? { ...DEFAULT_SORTING_STATES, ...prev.sortingStates, ...sortingStates }
      : prev.sortingStates,
    lyricsEditorSettings: lyricsEditorSettings
      ? {
          ...DEFAULT_LYRICS_EDITOR_SETTINGS,
          ...prev.lyricsEditorSettings,
          ...lyricsEditorSettings
        }
      : prev.lyricsEditorSettings
  };
};

export const updateUserSettingsOptimistically = async (
  patch: UserSettingsUpdate
): Promise<void> => {
  const prev = queryClient.getQueryData<UserSettings>(settingsQuery.all.queryKey);

  if (prev) {
    queryClient.setQueryData<UserSettings>(
      settingsQuery.all.queryKey,
      mergeSettingsPatch(prev, patch)
    );
  }

  try {
    await window.api.settings.saveUserSettings(patch);
  } catch (error) {
    if (prev) {
      queryClient.setQueryData<UserSettings>(settingsQuery.all.queryKey, prev);
    }
    console.error('Failed to save user settings:', error);
  }
};

export function useUiPreferences() {
  const { data: preferences = DEFAULT_UI_PREFERENCES } = useQuery({
    ...settingsQuery.all,
    staleTime: Infinity,
    select: (settings) => settings.uiPreferences ?? DEFAULT_UI_PREFERENCES
  });

  const setPreference = useCallback(
    <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
      void updateUserSettingsOptimistically({
        uiPreferences: { [key]: value }
      });
    },
    []
  );

  return { preferences, setPreference };
}

export function useSortingState<K extends keyof SortingStates>(
  page: K,
  fallback?: NonNullable<SortingStates[K]>
): [NonNullable<SortingStates[K]>, (order: NonNullable<SortingStates[K]>) => void] {
  const defaultOrder = (fallback ?? DEFAULT_SORTING_STATES[page]) as NonNullable<SortingStates[K]>;

  const { data: sortingOrder = defaultOrder } = useQuery({
    ...settingsQuery.all,
    staleTime: Infinity,
    select: (settings) =>
      (settings.sortingStates?.[page] ?? defaultOrder) as NonNullable<SortingStates[K]>
  });

  const setSortingOrder = useCallback(
    (order: NonNullable<SortingStates[K]>) => {
      void updateUserSettingsOptimistically({
        sortingStates: { [page]: order }
      });
    },
    [page]
  );

  return [sortingOrder, setSortingOrder];
}

export function useLyricsEditorSettings() {
  const { data: lyricsEditorSettings = DEFAULT_LYRICS_EDITOR_SETTINGS } = useQuery({
    ...settingsQuery.all,
    staleTime: Infinity,
    select: (settings) => settings.lyricsEditorSettings ?? DEFAULT_LYRICS_EDITOR_SETTINGS
  });

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setLyricsEditorSetting = useCallback(
    <K extends keyof LyricsEditorSettings>(
      key: K,
      value: LyricsEditorSettings[K],
      debounceMs = 0
    ) => {
      const prev = queryClient.getQueryData<UserSettings>(settingsQuery.all.queryKey);
      if (prev) {
        queryClient.setQueryData<UserSettings>(
          settingsQuery.all.queryKey,
          mergeSettingsPatch(prev, { lyricsEditorSettings: { [key]: value } })
        );
      }

      const persist = () => {
        void window.api.settings
          .saveUserSettings({ lyricsEditorSettings: { [key]: value } })
          .catch((error) => console.error('Failed to save lyrics editor settings:', error));
      };

      if (debounceMs > 0) {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(persist, debounceMs);
      } else {
        persist();
      }
    },
    []
  );

  return { lyricsEditorSettings, setLyricsEditorSetting };
}
