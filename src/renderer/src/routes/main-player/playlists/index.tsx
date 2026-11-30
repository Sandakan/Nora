import PlaylistsPage from '@renderer/components/PlaylistsPage/PlaylistsPage';
import { queryClient } from '@renderer/index';
import { playlistQuery } from '@renderer/queries/playlists';
import { playlistSearchSchema } from '@renderer/utils/zod/playlistSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/playlists/')({
  validateSearch: playlistSearchSchema,
  component: PlaylistsPage,
  loaderDeps: ({ search }) => ({
    sortingOrder: search.sortingOrder
  }),
  loader: async ({ deps }) => {
    await queryClient.ensureQueryData(
      playlistQuery.all({
        sortType: deps.sortingOrder || 'aToZ',
        start: 0,
        end: 30
      })
    );
  }
});
