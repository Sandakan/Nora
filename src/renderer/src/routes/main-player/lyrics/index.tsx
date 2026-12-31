import LyricsPage from '@renderer/components/LyricsPage/LyricsPage';
import { lyricsSchema } from '@renderer/utils/zod/lyricsSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/lyrics/')({
  component: LyricsPage,
  validateSearch: lyricsSchema
});
