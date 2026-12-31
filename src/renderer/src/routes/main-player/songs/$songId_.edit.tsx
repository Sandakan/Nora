import SongTagsEditingPage from '@renderer/components/SongTagsEditingPage/SongTagsEditingPage';
import { queryClient } from '@renderer/index';
import { songQuery } from '@renderer/queries/songs';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/songs/$songId_/edit')({
  component: SongTagsEditingPage,
  loader: async (route) => {
    const songId = Number(route.params.songId);

    await queryClient.ensureQueryData(songQuery.singleSongInfo({ songId }));
  }
});
