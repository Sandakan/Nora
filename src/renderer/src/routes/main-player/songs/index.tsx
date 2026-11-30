import { SongsPage } from '@renderer/components/SongsPage/SongsPage';
import { queryClient } from '@renderer/index';
import { songQuery } from '@renderer/queries/songs';
import { songSearchSchema } from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/songs/')({
  validateSearch: songSearchSchema,
  loaderDeps: ({ search }) => ({
    sortingOrder: search.sortingOrder,
    filteringOrder: search.filteringOrder
  }),
  loader: async ({ deps }) => {
    await queryClient.ensureQueryData(
      songQuery.all({
        sortType: deps.sortingOrder ?? 'aToZ',
        filterType: deps.filteringOrder ?? 'notSelected',
        start: 0,
        end: 0
      })
    );
  },
  component: SongsPage
});
