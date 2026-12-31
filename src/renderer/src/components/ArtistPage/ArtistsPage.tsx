import { Artist } from '@renderer/components/ArtistPage/Artist';
import {
  artistFilterOptions,
  artistSortOptions
} from '@renderer/components/ArtistPage/ArtistOptions';
import Button from '@renderer/components/Button';
import Dropdown from '@renderer/components/Dropdown';
import EmptyState from '@renderer/components/EmptyState';
import MainContainer from '@renderer/components/MainContainer';
import VirtualizedGrid from '@renderer/components/VirtualizedGrid';
import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import useSelectAllHandler from '@renderer/hooks/useSelectAllHandler';
import { useFilteringState, useSortingState } from '@renderer/hooks/useSettings';
import { artistQuery } from '@renderer/queries/aritsts';
import { store } from '@renderer/store/store';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { useContext, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const artistsRouteApi = getRouteApi('/main-player/artists/');

const MIN_ITEM_WIDTH = 175;
const MIN_ITEM_HEIGHT = 200;

export function ArtistsPage() {
  const isMultipleSelectionEnabled = useSelector(
    store,
    (state) => state.multipleSelectionsData.isEnabled
  );
  const multipleSelectionsData = useSelector(store, (state) => state.multipleSelectionsData);
  const [artistsPageSortingState, setArtistsPageSortingState] = useSortingState(
    'artistsPage',
    'aToZ'
  );
  const [artistsPageFilteringState, setArtistsPageFilteringState] = useFilteringState(
    'artistsPage',
    'notSelected'
  );

  const { toggleMultipleSelections } = useContext(AppUpdateContext);
  const {
    scrollTopOffset,
    sortingOrder = artistsPageSortingState || 'aToZ',
    filteringOrder = artistsPageFilteringState || 'notSelected'
  } = artistsRouteApi.useSearch();
  const { t } = useTranslation();
  const navigate = useNavigate({ from: '/main-player/artists/' });

  const {
    data: { data: artistsData }
  } = useSuspenseQuery(artistQuery.all({ sortType: sortingOrder, filterType: filteringOrder }));

  useEffect(() => {
    if (sortingOrder !== artistsPageSortingState) {
      setArtistsPageSortingState(sortingOrder);
    }
  }, [sortingOrder, artistsPageSortingState, setArtistsPageSortingState]);

  useEffect(() => {
    if (filteringOrder !== artistsPageFilteringState) {
      setArtistsPageFilteringState(filteringOrder);
    }
  }, [filteringOrder, artistsPageFilteringState, setArtistsPageFilteringState]);

  const selectAllHandler = useSelectAllHandler(artistsData, 'artist', 'artistId');

  return (
    <MainContainer
      className="appear-from-bottom artists-list-container h-full! overflow-hidden pb-0!"
      focusable
      onKeyDown={(e) => {
        if (e.ctrlKey && e.key === 'a') {
          e.stopPropagation();
          selectAllHandler();
        }
      }}
    >
      <>
        {artistsData.length > 0 && (
          <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight mt-1 mb-8 flex items-center pr-4 text-3xl font-medium">
            <div className="container flex">
              {t('common.artist_other')}{' '}
              <div className="other-stats-container text-font-color-black dark:text-font-color-white ml-12 flex items-center text-xs">
                {isMultipleSelectionEnabled ? (
                  <div className="text-font-color-highlight dark:text-dark-font-color-highlight text-sm">
                    {t('common.selectionWithCount', {
                      count: multipleSelectionsData.multipleSelections.length
                    })}
                  </div>
                ) : (
                  artistsData &&
                  artistsData.length > 0 && (
                    <span className="no-of-artists">
                      {t('common.artistWithCount', {
                        count: artistsData.length
                      })}
                    </span>
                  )
                )}
              </div>
            </div>
            <div className="other-control-container flex">
              <Button
                label={t(`common.${isMultipleSelectionEnabled ? 'unselectAll' : 'select'}`)}
                className="select-btn text-sm md:text-lg md:[&>.button-label-text]:hidden md:[&>.icon]:mr-0"
                iconName={isMultipleSelectionEnabled ? 'remove_done' : 'checklist'}
                clickHandler={() => toggleMultipleSelections(!isMultipleSelectionEnabled, 'artist')}
              />
              <Dropdown
                name="artistPageFilterDropdown"
                type={`${t('common.filterBy')} :`}
                value={filteringOrder}
                options={artistFilterOptions}
                onChange={(e) => {
                  navigate({
                    search: (prev) => ({
                      ...prev,
                      filteringOrder: e.currentTarget.value as ArtistFilterTypes
                    })
                  });
                }}
              />
              <Dropdown
                name="artistsSortDropdown"
                type={`${t('common.sortBy')} :`}
                value={sortingOrder}
                options={artistSortOptions}
                onChange={(e) => {
                  navigate({
                    search: (prev) => ({
                      ...prev,
                      sortingOrder: e.currentTarget.value as ArtistSortTypes
                    })
                  });
                }}
              />
            </div>
          </div>
        )}
        <div
          className={`artists-container flex h-full! flex-wrap ${!(artistsData && artistsData.length > 0) && 'hidden'}`}
        >
          {artistsData && artistsData.length > 0 && (
            <VirtualizedGrid
              data={artistsData}
              fixedItemWidth={MIN_ITEM_WIDTH}
              fixedItemHeight={MIN_ITEM_HEIGHT}
              scrollTopOffset={scrollTopOffset}
              onDebouncedScroll={(range) => {
                navigate({
                  replace: true,
                  search: (prev) => ({ ...prev, scrollTopOffset: range.startIndex })
                });
              }}
              itemContent={(index, artist) => {
                return (
                  <Artist
                    index={index}
                    key={artist.artistId}
                    className="mb-4"
                    songIds={artist.songs.map((song) => song.songId)}
                    selectAllHandler={selectAllHandler}
                    appearFromBottom={false}
                    {...artist}
                  />
                );
              }}
            />
          )}
        </div>
        {artistsData && artistsData.length === 0 && (
          <EmptyState
            iconName="artist"
            title={t('artistsPage.empty')}
            className="no-songs-container my-[10%]"
          />
        )}
      </>
    </MainContainer>
  );
}
