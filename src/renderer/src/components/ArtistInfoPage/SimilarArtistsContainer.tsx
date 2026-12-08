import { store } from '@renderer/store/store';
import { useStore } from '@tanstack/react-store';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Artist } from '../ArtistPage/Artist';
import TitleContainer from '../TitleContainer';
import UnAvailableArtist from './UnAvailableArtist';

type Props = { similarArtists: SimilarArtistInfo };

const SimilarArtistsContainer = ({ similarArtists }: Props) => {
  const bodyBackgroundImage = useStore(store, (state) => state.bodyBackgroundImage);
  const { t } = useTranslation();

  const { availArtistComponents, unAvailArtistComponents } = useMemo(() => {
    const { availableArtists = [], unAvailableArtists = [] } = similarArtists;

    const availableArtistsComponents = availableArtists
      .filter((a): a is SimilarArtist & { artistData: Artist } => Boolean(a.artistData))
      .map((availArtist, index) => {
        const artistData = availArtist.artistData;
        return (
          <Artist
            index={index}
            key={artistData.artistId}
            className="mb-4"
            artistId={artistData.artistId}
            name={artistData.name}
            artworkPaths={artistData.artworkPaths}
            onlineArtworkPaths={artistData.onlineArtworkPaths}
            songIds={artistData.songs.map((song) => song.songId)}
            isAFavorite={artistData.isAFavorite}
          />
        );
      });

    const unAvailableArtistsComponents = unAvailableArtists.map((unAvailArtist) => (
      <UnAvailableArtist
        key={unAvailArtist.mbid ?? unAvailArtist.url}
        name={unAvailArtist.name}
        url={unAvailArtist.url}
      />
    ));

    return {
      availArtistComponents: availableArtistsComponents,
      unAvailArtistComponents: unAvailableArtistsComponents
    };
  }, [similarArtists]);

  if (availArtistComponents.length === 0 && unAvailArtistComponents.length === 0) return null;

  return (
    <div className="pl-8">
      {availArtistComponents.length > 0 && (
        <>
          <TitleContainer
            title={t('artistInfoPage.similarArtistsInLibrary', 'Similar Artists in Your Library')}
            titleClassName="text-2xl! text-font-color-black dark:text-font-color-white"
            className={`title-container ${
              bodyBackgroundImage
                ? 'text-font-color-white'
                : 'text-font-color-black dark:text-font-color-white'
            } mt-1 mb-4 pr-4 text-2xl`}
          />
          <div className="my-2 flex flex-wrap">{availArtistComponents}</div>
        </>
      )}
      {unAvailArtistComponents.length > 0 && (
        <>
          <TitleContainer
            title={t('artistInfoPage.otherSimilarArtists', 'Other Similar Artists')}
            titleClassName="text-2xl! text-font-color-black font-normal! dark:text-font-color-white"
            className={`title-container ${
              bodyBackgroundImage
                ? 'text-font-color-white'
                : 'text-font-color-black dark:text-font-color-white'
            } mt-1 mb-4 pr-4 text-2xl`}
          />
          <div className="flex flex-wrap">{unAvailArtistComponents}</div>
        </>
      )}
    </div>
  );
};

export default SimilarArtistsContainer;
