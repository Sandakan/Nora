import SearchPage from '@renderer/components/SearchPage/SearchPage';
import { searchPageSchema } from '@renderer/utils/zod/searchPageSchema';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/main-player/search/')({
  validateSearch: searchPageSchema,
  component: SearchPage
  // loaderDeps: ({ search }) => ({ search }),
  // loader: ({ deps }) => {
  //   const { search } = deps;

  // if ((search.keyword ?? '').trim().length === 0) return;
  // return queryClient.ensureQueryData(
  //   searchQuery.query({
  //     keyword: search.keyword ?? '',
  //     filter: search.filterBy ?? 'all',
  //     isSimilaritySearchEnabled: search.isSimilaritySearchEnabled ?? false,
  //     updateSearchHistory: true
  //   })
  // );
  // }
});
