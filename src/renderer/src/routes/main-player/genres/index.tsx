import { GenresPage } from '@renderer/components/GenresPage/GenresPage';
import { queryClient } from '@renderer/index';
import { genreQuery } from '@renderer/queries/genres';
import { genreSearchSchema } from '@renderer/utils/zod/genreSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/genres/')({
  validateSearch: genreSearchSchema,
  component: GenresPage,
  loaderDeps: ({ search }) => ({
    sortingOrder: search.sortingOrder
  }),
  loader: async ({ deps }) => {
    await queryClient.ensureQueryData(
      genreQuery.all({
        sortType: deps.sortingOrder || 'aToZ',
        start: 0,
        end: 30
      })
    );
  }
});
