import { queryClient } from '@renderer/index';
import { searchQuery } from '@renderer/queries/search';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import Button from '../Button';
import EmptyState from '../EmptyState';
import RecentSearchResult from './RecentSearchResult';

type Props = {
  searchInput: string;
  searchResults?: SearchResult;

  updateSearchInput: (input: string) => void;
};

const SearchStartPlaceholder = (props: Props) => {
  const { t } = useTranslation();

  const { searchInput, updateSearchInput } = props;

  const { data: recentSearchResults } = useSuspenseQuery(searchQuery.recentResults);

  useEffect(() => {
    const manageSearchResultsUpdatesInSearchPage = (e: Event) => {
      if ('detail' in e) {
        const dataEvents = (e as DetailAvailableEvent<DataUpdateEvent[]>).detail;
        for (let i = 0; i < dataEvents.length; i += 1) {
          const event = dataEvents[i];
          if (event.dataType === 'userData/recentSearches')
            queryClient.invalidateQueries(searchQuery.recentResults);
        }
      }
    };
    document.addEventListener('app/dataUpdates', manageSearchResultsUpdatesInSearchPage);
    return () => {
      document.removeEventListener('app/dataUpdates', manageSearchResultsUpdatesInSearchPage);
    };
  }, []);

  const recentSearchResultComponents = useMemo(
    () =>
      recentSearchResults.length > 0
        ? recentSearchResults.map((result, index) => (
            <RecentSearchResult
              key={index}
              result={result}
              clickHandler={() => updateSearchInput(result)}
            />
          ))
        : [],
    [recentSearchResults, updateSearchInput]
  );

  return (
    <>
      {searchInput.trim() === '' && (
        <EmptyState
          iconName="category_search"
          title={t('searchPage.searchForAnythingInLibrary')}
          className="search-start-placeholder active appear-from-bottom relative h-full!"
        >
          <div className="recent-search-results-container mt-4 flex w-[clamp(12.5rem,90%,50rem)] flex-wrap items-center justify-center">
            {recentSearchResultComponents}
          </div>
          {recentSearchResultComponents.length > 0 && (
            <Button
              label="clear search history"
              className="text-font-color-highlight! dark:text-dark-font-color-highlight/75! m-0! mt-4! rounded-none! border-0! p-0! outline-offset-1 hover:underline focus-visible:outline!"
              clickHandler={(_, setIsDisabled) => {
                setIsDisabled(true);
                window.api.search.clearSearchHistory().catch((err) => {
                  setIsDisabled(false);
                  console.warn(err);
                });
              }}
              pendingAnimationOnDisabled
              pendingClassName="mr-2"
            />
          )}
        </EmptyState>
      )}
    </>
  );
};

export default SearchStartPlaceholder;
