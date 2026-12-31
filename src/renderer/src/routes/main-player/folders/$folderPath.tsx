import MusicFolderInfoPage from '@renderer/components/MusicFoldersPage/FolderInfoPage';
import { songSearchSchema } from '@renderer/utils/zod/songSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/folders/$folderPath')({
  validateSearch: songSearchSchema,
  component: MusicFolderInfoPage
});
