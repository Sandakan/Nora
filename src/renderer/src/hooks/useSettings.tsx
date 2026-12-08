import {
  DEFAULT_FILTERING_STATES,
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

export const getCachedFilteringStates = (): FilteringStates =>
  getCachedUserSettings()?.filteringStates ?? DEFAULT_FILTERING_STATES;

export const getCachedLyricsEditorSettings = (): LyricsEditorSettings =>
  getCachedUserSettings()?.lyricsEditorSettings ?? DEFAULT_LYRICS_EDITOR_SETTINGS;

export const mergeSettingsPatch = (prev: UserSettings, patch: UserSettingsUpdate): UserSettings => {
  const { uiPreferences, sortingStates, filteringStates, lyricsEditorSettings, ...scalarPatch } =
    patch;

  const mergedSortingPerItem =
    prev.sortingStates?.perItem || sortingStates?.perItem
      ? {
          ...(prev.sortingStates?.perItem ?? {}),
          ...(sortingStates?.perItem ?? {})
        }
      : undefined;

  const mergedFilteringPerItem =
    prev.filteringStates?.perItem || filteringStates?.perItem
      ? {
          ...(prev.filteringStates?.perItem ?? {}),
          ...(filteringStates?.perItem ?? {})
        }
      : undefined;

  return {
    ...prev,
    ...scalarPatch,
    uiPreferences: uiPreferences
      ? { ...DEFAULT_UI_PREFERENCES, ...prev.uiPreferences, ...uiPreferences }
      : prev.uiPreferences,
    sortingStates: sortingStates
      ? {
          ...DEFAULT_SORTING_STATES,
          ...prev.sortingStates,
          ...sortingStates,
          ...(mergedSortingPerItem ? { perItem: mergedSortingPerItem } : {})
        }
      : prev.sortingStates,
    filteringStates: filteringStates
      ? {
          ...DEFAULT_FILTERING_STATES,
          ...prev.filteringStates,
          ...filteringStates,
          ...(mergedFilteringPerItem ? { perItem: mergedFilteringPerItem } : {})
        }
      : prev.filteringStates,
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

export function useSortingState<K extends Exclude<keyof SortingStates, 'perItem'>>(
  page: K,
  fallback?: NonNullable<SortingStates[K]>,
  itemKey?: string
): [NonNullable<SortingStates[K]>, (order: NonNullable<SortingStates[K]>) => void] {
  const defaultOrder = (fallback ?? DEFAULT_SORTING_STATES[page]) as NonNullable<SortingStates[K]>;

  const { data: sortingOrder = defaultOrder } = useQuery({
    ...settingsQuery.all,
    staleTime: Infinity,
    select: (settings) => {
      const itemOverride = itemKey ? settings.sortingStates?.perItem?.[itemKey] : undefined;
      return (itemOverride ?? settings.sortingStates?.[page] ?? defaultOrder) as NonNullable<
        SortingStates[K]
      >;
    }
  });

  const setSortingOrder = useCallback(
    (order: NonNullable<SortingStates[K]>) => {
      void updateUserSettingsOptimistically({
        sortingStates: itemKey
          ? { perItem: { [itemKey]: order as SongSortTypes } }
          : { [page]: order }
      });
    },
    [page, itemKey]
  );

  return [sortingOrder, setSortingOrder];
}

export function useFilteringState<K extends Exclude<keyof FilteringStates, 'perItem'>>(
  page: K,
  fallback?: NonNullable<FilteringStates[K]>,
  itemKey?: string
): [NonNullable<FilteringStates[K]>, (filter: NonNullable<FilteringStates[K]>) => void] {
  const defaultFilter = (fallback ?? DEFAULT_FILTERING_STATES[page]) as NonNullable<
    FilteringStates[K]
  >;

  const { data: filteringOrder = defaultFilter } = useQuery({
    ...settingsQuery.all,
    staleTime: Infinity,
    select: (settings) => {
      const itemOverride = itemKey ? settings.filteringStates?.perItem?.[itemKey] : undefined;
      return (itemOverride ?? settings.filteringStates?.[page] ?? defaultFilter) as NonNullable<
        FilteringStates[K]
      >;
    }
  });

  const setFilteringOrder = useCallback(
    (filter: NonNullable<FilteringStates[K]>) => {
      void updateUserSettingsOptimistically({
        filteringStates: itemKey
          ? { perItem: { [itemKey]: filter as SongFilterTypes } }
          : { [page]: filter }
      });
    },
    [page, itemKey]
  );

  return [filteringOrder, setFilteringOrder];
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
