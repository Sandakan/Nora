import { SongInfoPage } from '@renderer/components/SongInfoPage/SongInfoPage';
import { queryClient } from '@renderer/index';
import { listenQuery } from '@renderer/queries/listens';
import { songQuery } from '@renderer/queries/songs';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/songs/$songId')({
  component: SongInfoPage,
  loader: async (route) => {
    const songId = Number(route.params.songId);

    await queryClient.ensureQueryData(listenQuery.single({ songId }));
    await queryClient.ensureQueryData(songQuery.singleSongInfo({ songId }));
  }
});
