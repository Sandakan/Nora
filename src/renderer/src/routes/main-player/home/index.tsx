import { HomePage } from '@renderer/components/HomePage/HomePage';
import { queryClient } from '@renderer/index';
import { artistQuery } from '@renderer/queries/aritsts';
import { homeQuery } from '@renderer/queries/home';
import { recommendationQuery } from '@renderer/queries/recommendations';
import { songQuery } from '@renderer/queries/songs';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/home/')({
  component: HomePage,
  loader: async () => {
    await queryClient.ensureQueryData(
      songQuery.all({ sortType: 'dateAddedDescending', start: 0, end: 30 })
    );
    await queryClient.ensureQueryData(homeQuery.recentlyPlayedSongs);
    await queryClient.ensureQueryData(homeQuery.recentSongArtists);
    await queryClient.ensureQueryData(homeQuery.mostLovedSongs);
    await queryClient.ensureQueryData(
      artistQuery.all({
        sortType: 'mostLovedDescending',
        filterType: 'notSelected',
        start: 0,
        end: 30
      })
    );
    await queryClient.ensureQueryData(recommendationQuery.personalized({ limit: 15 }));
  }
});
