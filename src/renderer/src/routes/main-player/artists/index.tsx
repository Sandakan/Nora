import { ArtistsPage } from '@renderer/components/ArtistPage/ArtistsPage';
import { queryClient } from '@renderer/index';
import { artistQuery } from '@renderer/queries/aritsts';
import { artistSearchSchema } from '@renderer/utils/zod/artistSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/artists/')({
  validateSearch: artistSearchSchema,
  component: ArtistsPage,
  loaderDeps: ({ search }) => ({
    sortingOrder: search.sortingOrder,
    filteringOrder: search.filteringOrder
  }),
  loader: async ({ deps }) => {
    await queryClient.ensureQueryData(
      artistQuery.all({
        sortType: deps.sortingOrder || 'aToZ',
        filterType: deps.filteringOrder || 'notSelected',
        start: 0,
        end: 30
      })
    );
  }
});
