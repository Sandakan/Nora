import PlaylistInfoPage from '@renderer/components/PlaylistsInfoPage/PlaylistInfoPage';
import { queryClient } from '@renderer/index';
import { playlistQuery } from '@renderer/queries/playlists';
import { songSearchSchema } from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/playlists/$playlistId')({
  validateSearch: songSearchSchema,
  component: PlaylistInfoPage,
  loader: async ({ params }) => {
    await queryClient.ensureQueryData(
      playlistQuery.single({ playlistId: Number(params.playlistId) })
    );
  }
});
