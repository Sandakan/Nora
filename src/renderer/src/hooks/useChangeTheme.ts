import { queryClient } from '@renderer/index';
import { settingsMutation, settingsQuery } from '@renderer/queries/settings';
import { useMutation } from '@tanstack/react-query';
import { useCallback } from 'react';

type UserSettingsData = Awaited<ReturnType<typeof window.api.settings.getUserSettings>>;

const resolveNextIsDarkMode = (prevIsDarkMode: boolean, theme?: AppTheme) => {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (theme === 'system') return prevIsDarkMode;
  return !prevIsDarkMode;
};

export function useChangeTheme() {
  const applyOptimisticTheme = useCallback((theme?: AppTheme) => {
    const prevSettings = queryClient.getQueryData<UserSettingsData>(settingsQuery.all.queryKey);
    if (!prevSettings) return { prevSettings: undefined, nextIsDarkMode: undefined };

    const nextIsDarkMode = resolveNextIsDarkMode(prevSettings.isDarkMode, theme);
    queryClient.setQueryData<UserSettingsData>(settingsQuery.all.queryKey, {
      ...prevSettings,
      isDarkMode: nextIsDarkMode,
      useSystemTheme: theme === 'system'
    });
    document.body.classList.toggle('dark', nextIsDarkMode);

    return { prevSettings, nextIsDarkMode };
  }, []);

  const mutation = useMutation({
    mutationKey: settingsMutation.changeAppTheme.mutationKey,
    mutationFn: async (theme?: AppTheme) => {
      window.api.theme.changeAppTheme(theme);
    },
    onMutate: async (theme) => {
      await queryClient.cancelQueries({ queryKey: settingsQuery.all.queryKey });
      return applyOptimisticTheme(theme);
    },
    onError: (_, __, context) => {
      if (context?.prevSettings) {
        queryClient.setQueryData<UserSettingsData>(
          settingsQuery.all.queryKey,
          context.prevSettings
        );
        document.body.classList.toggle('dark', context.prevSettings.isDarkMode);
      }
    },
    onSettled: () => queryClient.invalidateQueries(settingsQuery.all)
  });

  return {
    changeAppTheme: mutation.mutate,
    applyOptimisticTheme
  };
}
