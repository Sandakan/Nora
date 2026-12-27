import MiniPlayer from '@renderer/components/MiniPlayer/MiniPlayer';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/mini-player/')({
  component: MiniPlayer
});
