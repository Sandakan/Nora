import { MainPlayerLayout } from '@renderer/components/MainPlayerLayout';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player')({
  component: MainPlayerLayout
});
