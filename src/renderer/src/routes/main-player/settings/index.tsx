import SettingsPage from '@renderer/components/SettingsPage/SettingsPage';
import { queryClient } from '@renderer/index';
import { settingsQuery } from '@renderer/queries/settings';
import { createFileRoute } from '@tanstack/react-router';

export interface SettingsSearchParams {
  section?: string;
  highlightPath?: string;
}

export const Route = createFileRoute('/main-player/settings/')({
  component: SettingsPage,
  validateSearch: (search: Record<string, unknown>): SettingsSearchParams => ({
    section: typeof search.section === 'string' ? search.section : undefined,
    highlightPath: typeof search.highlightPath === 'string' ? search.highlightPath : undefined
  }),
  loader: async () => {
    await Promise.all([
      queryClient.ensureQueryData(settingsQuery.all),
      queryClient.ensureQueryData(settingsQuery.unparsableSongs)
    ]);
  }
});
