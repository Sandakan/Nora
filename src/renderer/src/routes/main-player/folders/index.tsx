import MusicFoldersPage from '@renderer/components/MusicFoldersPage/MusicFoldersPage';
import { folderSearchSchema } from '@renderer/utils/zod/folderSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/folders/')({
  validateSearch: folderSearchSchema,
  component: MusicFoldersPage
});
