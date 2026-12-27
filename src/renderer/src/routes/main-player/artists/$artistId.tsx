import { ArtistInfoPage } from '@renderer/components/ArtistInfoPage/ArtistInfoPage';
import { queryClient } from '@renderer/index';
import { artistQuery } from '@renderer/queries/aritsts';
import { songSearchSchema } from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/artists/$artistId')({
  validateSearch: songSearchSchema,
  component: ArtistInfoPage,
  loader: async (route) => {
    const artistId = Number(route.params.artistId);

    await queryClient.ensureQueryData(artistQuery.single({ artistId }));
  }
});
