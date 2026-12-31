import HistoryPlaylistInfoPage from '@renderer/components/PlaylistsInfoPage/HistoryPlaylistPage';
import { songSearchSchema } from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/playlists/history')({
  validateSearch: songSearchSchema,
  component: HistoryPlaylistInfoPage
});
