import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import EmptyState from '../EmptyState';
import RecentSearchResult from './RecentSearchResult';

type Props = {
  searchResults: SearchResult;
  searchInput: string;

  updateSearchInput: (input: string) => void;
};

const NoSearchResultsContainer = (props: Props) => {
  const { t } = useTranslation();

  const { searchInput, searchResults, updateSearchInput } = props;
  const { albums, artists, genres, playlists, songs } = searchResults;

  const availableSearchResultComponents = useMemo(
    () =>
      searchResults.availableResults.length > 0
        ? searchResults.availableResults.map((result, index) => (
            <RecentSearchResult
              key={index}
              result={result}
              clickHandler={() => {
                updateSearchInput(result);
              }}
            />
          ))
        : [],
    [searchResults.availableResults, updateSearchInput]
  );

  return (
    <>
      {songs.length === 0 &&
        artists.length === 0 &&
        albums.length === 0 &&
        playlists.length === 0 &&
        genres.length === 0 &&
        searchInput.trim() !== '' && (
          <EmptyState
            iconName="search_off"
            title={t('searchPage.noResults')}
            className="no-search-results-container active appear-from-bottom relative mt-16 h-auto"
          >
            <div className="recent-search-results-container mt-2 flex flex-wrap items-center justify-center px-[15%]">
              {availableSearchResultComponents}
            </div>
          </EmptyState>
        )}
    </>
  );
};

export default NoSearchResultsContainer;
