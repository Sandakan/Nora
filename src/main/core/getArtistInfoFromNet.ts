import { db } from '@main/db/db';
import { getArtistById } from '@main/db/queries/artists';
import { linkArtworksToArtist, saveArtworks } from '@main/db/queries/artworks';
import { default as stringSimilarity, ReturnTypeEnums } from 'didyoumean2';

import type { DeezerArtistInfo, DeezerArtistInfoApi } from '../../types/deezer_api';
import logger from '../logger';
import { checkIfConnectedToInternet, dataUpdateEvent } from '../main';
import generatePalette from '../other/generatePalette';
import { getArtistOnlineInfoFromListenBrainz } from '../other/listenBrainz/getOnlineInfo';
import { convertToArtist } from '../utils/convert';

const DEEZER_BASE_URL = 'https://api.deezer.com/';

const getArtistInfoFromDeezer = async (artistName: string): Promise<DeezerArtistInfo[]> => {
  const isConnectedToInternet = checkIfConnectedToInternet();
  if (isConnectedToInternet) {
    try {
      const url = new URL('/search/artist', DEEZER_BASE_URL);
      url.searchParams.set('q', encodeURIComponent(artistName.trim()));

      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as DeezerArtistInfoApi;
        if (data.total > 0) return data.data;

        logger.info('No matching artists results on Deezer', { artistName });
        return [];
      }
      logger.warn('Failed to fetch artist info from Deezer', {
        status: res.status,
        statusText: res.statusText
      });
      return [];
    } catch (error) {
      logger.error(`Failed to parse json data fetched from deezer api about artists artworks.`, {
        error
      });
      return [];
    }
  } else {
    logger.warn(
      `Failed to fetch from deezer api about artists artworks. App is not connected to the internet.`,
      { isConnectedToInternet }
    );
    return [];
  }
};

const validDeezerArtistImageUrlRegex = /\/artist\/\w+\//;

const getAValidDeezerArtistImage = (imageUrl: string) => {
  const isValid = validDeezerArtistImageUrlRegex.test(imageUrl);
  validDeezerArtistImageUrlRegex.lastIndex = 0;

  if (isValid) return imageUrl;
  return undefined;
};

const getArtistArtworksFromNet = async (artist: SavableArtist) => {
  if (artist.onlineArtworkPaths) return artist.onlineArtworkPaths;
  const isConnectedToInternet = checkIfConnectedToInternet();

  if (isConnectedToInternet) {
    const info = await getArtistInfoFromDeezer(artist.name);
    if (info.length > 0) {
      const closestResult = stringSimilarity(
        artist.name,
        info as unknown as Record<string, unknown>[],
        {
          caseSensitive: false,
          matchPath: ['name'],
          returnType: ReturnTypeEnums.FIRST_CLOSEST_MATCH
        }
      ) as unknown as DeezerArtistInfo | null;

      if (closestResult) {
        const picture_xl = getAValidDeezerArtistImage(closestResult?.picture_xl);
        const picture_small = getAValidDeezerArtistImage(
          closestResult?.picture_small ||
            closestResult?.picture_medium ||
            closestResult?.picture_big ||
            closestResult?.picture_xl
        );
        const picture_medium = getAValidDeezerArtistImage(
          closestResult?.picture_medium ||
            closestResult?.picture_big ||
            closestResult?.picture_xl ||
            closestResult?.picture_small
        );

        if (picture_small && picture_medium)
          return {
            picture_small,
            picture_medium,
            picture_xl
          };
        logger.debug(`Artist artwork for ${artist.artistId} from deezer is a placeholder image.`, {
          images: [
            closestResult?.picture_small,
            closestResult?.picture_medium,
            closestResult?.picture_big,
            closestResult?.picture_xl
          ]
        });
      }
    }
  }
  return undefined;
};

const saveArtistOnlineArtworks = async (artistId: number, artistArtworks: OnlineArtistArtworks) => {
  const artworks: { path: string; width: number; height: number }[] = [];

  if (artistArtworks.picture_small) {
    artworks.push({
      path: artistArtworks.picture_small,
      width: 56,
      height: 56
    });
  }

  if (artistArtworks.picture_medium) {
    artworks.push({
      path: artistArtworks.picture_medium,
      width: 250,
      height: 250
    });
  }

  if (artistArtworks.picture_xl) {
    artworks.push({
      path: artistArtworks.picture_xl,
      width: 1000,
      height: 1000
    });
  }

  await db.transaction(async (trx) => {
    const savedArtworks = await saveArtworks(
      artworks.map((artwork) => ({ ...artwork, source: 'REMOTE' })),
      trx
    );

    await linkArtworksToArtist(
      savedArtworks.map((artwork) => ({
        artistId: Number(artistId),
        artworkId: artwork.id
      })),
      trx
    );
  });
};

const inFlightArtistInfo = new Map<number, Promise<ArtistInfoFromNet>>();

const getArtistInfoFromNet = (artistId: number): Promise<ArtistInfoFromNet> => {
  const existing = inFlightArtistInfo.get(artistId);
  if (existing) return existing;

  const promise = getArtistInfoFromNetInternal(artistId).finally(() => {
    inFlightArtistInfo.delete(artistId);
  });
  inFlightArtistInfo.set(artistId, promise);
  return promise;
};

const getArtistInfoFromNetInternal = async (artistId: number): Promise<ArtistInfoFromNet> => {
  logger.debug(
    `Requested artist information related to an artist with id ${artistId} from the internet`
  );
  const artistData = await getArtistById(artistId);

  if (!artistData) {
    logger.error(`Artist with id of ${artistId} not found in the database.`);
    throw new Error('ARTIST_NOT_FOUND' as MessageCodes);
  }

  const artist = convertToArtist(artistData);

  const [artistArtworks, lbOnlineInfo] = await Promise.all([
    getArtistArtworksFromNet(artist),
    getArtistOnlineInfoFromListenBrainz(artistId).catch((err) => {
      logger.debug('Failed to fetch ListenBrainz online artist info', { artistId, err });
      return undefined;
    })
  ]);

  if (artistArtworks) {
    const artistPalette = await generatePalette(artistArtworks.picture_medium);

    if (!artist.onlineArtworkPaths) {
      await saveArtistOnlineArtworks(artistId, artistArtworks);
      dataUpdateEvent('artists/artworks');
    }
    return {
      artistArtworks,
      artistPalette,
      ...(lbOnlineInfo ?? {})
    };
  }

  if (lbOnlineInfo) {
    return {
      ...lbOnlineInfo
    };
  }

  const errMessage = `Failed to fetch artist artworks from deezer network.`;
  logger.error(errMessage, { artistId, artistArtworks });
  throw new Error(errMessage);
};

export default getArtistInfoFromNet;
