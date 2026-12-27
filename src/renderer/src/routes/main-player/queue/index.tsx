import QueuePage from '@renderer/components/QueuePage/QueuePage';
import { baseInfoPageSearchParamsSchema } from '@renderer/utils/zod/baseInfoPageSearchParamsSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/queue/')({
  component: QueuePage,
  validateSearch: baseInfoPageSearchParamsSchema
});
