import LyricsEditingPage from '@renderer/components/LyricsEditingPage/LyricsEditingPage';
import { lyricsEditorSchema } from '@renderer/utils/zod/lyricsEditorSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/lyrics/editor/$songId')({
  component: LyricsEditingPage,
  validateSearch: lyricsEditorSchema
});
