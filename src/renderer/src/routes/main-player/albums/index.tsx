import { AlbumsPage } from '@renderer/components/AlbumsPage/AlbumsPage';
import { queryClient } from '@renderer/index';
import { albumQuery } from '@renderer/queries/albums';
import { albumSearchSchema } from '@renderer/utils/zod/albumSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/albums/')({
  validateSearch: albumSearchSchema,
  component: AlbumsPage,
  loaderDeps: ({ search }) => ({
    sortingOrder: search.sortingOrder
  }),
  loader: async ({ deps }) => {
    await queryClient.ensureQueryData(
      albumQuery.all({
        sortType: deps.sortingOrder || 'aToZ',
        start: 0,
        end: 0
      })
    );
  }
});
