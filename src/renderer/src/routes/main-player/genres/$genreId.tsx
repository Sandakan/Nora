import { GenreInfoPage } from '@renderer/components/GenreInfoPage/GenreInfoPage';
import { queryClient } from '@renderer/index';
import { genreQuery } from '@renderer/queries/genres';
import { songSearchSchema } from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/genres/$genreId')({
  validateSearch: songSearchSchema,
  component: GenreInfoPage,
  loader: async ({ params }) => {
    await queryClient.ensureQueryData(genreQuery.single({ genreId: Number(params.genreId) }));
  }
});
