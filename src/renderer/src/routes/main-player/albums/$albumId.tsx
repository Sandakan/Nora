import { AlbumInfoPage } from '@renderer/components/AlbumInfoPage/AlbumInfoPage';
import { queryClient } from '@renderer/index';
import { albumQuery } from '@renderer/queries/albums';
import { songSearchSchema } from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/albums/$albumId')({
  validateSearch: songSearchSchema,
  component: AlbumInfoPage,
  loader: async ({ params }) => {
    await queryClient.ensureQueryData(albumQuery.single({ albumId: Number(params.albumId) }));
  }
});
