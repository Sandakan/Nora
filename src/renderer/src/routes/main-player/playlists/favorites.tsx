import FavoritesPlaylistInfoPage from '@renderer/components/PlaylistsInfoPage/FavoritesPlaylistPage';
import { songSearchSchema } from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/playlists/favorites')({
  validateSearch: songSearchSchema,
  component: FavoritesPlaylistInfoPage
});
