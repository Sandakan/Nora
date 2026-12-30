import { SongsPage } from '@renderer/components/SongsPage/SongsPage';
import { queryClient } from '@renderer/index';
import { settingsQuery } from '@renderer/queries/settings';
import { songQuery } from '@renderer/queries/songs';
import {
  resolveSongFilterOrder,
  resolveSongSortOrder,
  songSearchSchema
} from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/songs/')({
  validateSearch: songSearchSchema,
  loaderDeps: ({ search }) => ({
    sortingOrder: search.sortingOrder,
    filteringOrder: search.filteringOrder
  }),
  loader: async ({ deps }) => {
    const settings = await queryClient.ensureQueryData(settingsQuery.all);
    const sortType = resolveSongSortOrder(deps.sortingOrder, settings.sortingStates?.songsPage);
    const filterType = resolveSongFilterOrder(
      deps.filteringOrder,
      settings.filteringStates?.songsPage
    );

    await queryClient.ensureQueryData(
      songQuery.all({
        sortType,
        filterType,
        start: 0,
        end: 0
      })
    );
  },
  component: SongsPage
});
