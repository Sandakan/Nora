import { HomeRedirect } from '@renderer/components/Preloader/HomeRedirect';
import Preloader from '@renderer/components/Preloader/Preloader';
import { settingsQuery } from '@renderer/queries/settings';
import { createFileRoute } from '@tanstack/react-router';

import { queryClient, router } from '..';

export const Route = createFileRoute('/')({
  component: HomeRedirect,
  pendingComponent: Preloader,
  loader: async () => {
    await Promise.all([
      queryClient.ensureQueryData(settingsQuery.all),
      router.preloadRoute({ to: '/main-player/home' })
    ]);
  },
  // override pendingMs to 0 to show preloader immediately
  pendingMs: 0,
  // ensure preloader shows for at least 1000ms
  pendingMinMs: 1000
});
