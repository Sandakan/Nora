import { db } from '@main/db/db';
import { getArtistById } from '@main/db/queries/artists';
import { linkArtworksToArtist, saveArtworks } from '@main/db/queries/artworks';
import { default as stringSimilarity, ReturnTypeEnums } from 'didyoumean2';
import { net } from 'electron';

import { version } from '../../../package.json';
import type { DeezerArtistInfo, DeezerArtistInfoApi } from '../../types/deezer_api';
import type { MusicBrainzArtistDataAPI } from '../../types/musicbrainz_artist_data_api';
import logger from '../logger';
import { checkIfConnectedToInternet, dataUpdateEvent } from '../main';
import generatePalette from '../other/generatePalette';
import { getArtistOnlineInfoFromListenBrainz } from '../other/listenBrainz/getOnlineInfo';
import { convertToArtist } from '../utils/convert';

const DEEZER_BASE_URL = 'https://api.deezer.com/';
const MUSICBRAINZ_BASE_URL = 'https://musicbrainz.org/ws/2/';
const MUSICBRAINZ_RATE_LIMIT_MS = 1100;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_MBID_DEEZER_CANDIDATES = 5;
const DEEZER_ARTIST_URL_REGEX = /deezer\.com\/artist\/(\d+)/i;

let lastMusicBrainzRequestAtMs = 0;

export function resetMusicBrainzRateLimitForTest(): void {
  lastMusicBrainzRequestAtMs = 0;
}

async function waitForMusicBrainzRateLimit(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastMusicBrainzRequestAtMs;
  if (lastMusicBrainzRequestAtMs > 0 && elapsed < MUSICBRAINZ_RATE_LIMIT_MS) {
    await new Promise((resolve) => setTimeout(resolve, MUSICBRAINZ_RATE_LIMIT_MS - elapsed));
  }
  lastMusicBrainzRequestAtMs = Date.now();
}

async function fetchWithTimeout(url: string | URL, headers?: Record<string, string>) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await net.fetch(url.toString(), { headers, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getDeezerArtistIdsFromMusicBrainz(mbid: string): Promise<string[]> {
  if (!checkIfConnectedToInternet()) return [];

  try {
    await waitForMusicBrainzRateLimit();
    const url = `${MUSICBRAINZ_BASE_URL}artist/${encodeURIComponent(mbid.trim())}?inc=url-rels&fmt=json`;
    const res = await fetchWithTimeout(url, {
      Accept: 'application/json',
      'User-Agent': `Nora/${version} (https://github.com/Sandakan/Nora)`
    });

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      logger.debug('MusicBrainz artist url-rels lookup did not succeed', {
        mbid,
        status: res.status
      });
      return [];
    }

    const data = (await res.json()) as Partial<MusicBrainzArtistDataAPI>;
    const relations = Array.isArray(data.relations) ? data.relations : [];

    // Prioritize active relations without source/target credit overrides (collabs/tributes)
    const prioritized = [...relations].sort((a, b) => {
      const score = (r: (typeof relations)[number]) =>
        (r.ended ? 2 : 0) + (r['source-credit'] || r['target-credit'] ? 1 : 0);
      return score(a) - score(b);
    });

    const seen = new Set<string>();
    const ids: string[] = [];
    for (const rel of prioritized) {
      const resource = rel.url?.resource;
      if (!resource) continue;
      const match = resource.match(DEEZER_ARTIST_URL_REGEX);
      if (match?.[1] && !seen.has(match[1])) {
        seen.add(match[1]);
        ids.push(match[1]);
        if (ids.length >= MAX_MBID_DEEZER_CANDIDATES) break;
      }
    }

    return ids;
  } catch (error) {
    logger.debug('Failed to fetch Deezer relation IDs from MusicBrainz', { mbid, error });
    return [];
  }
}

export async function getArtistInfoFromDeezerById(
  deezerArtistId: string
): Promise<DeezerArtistInfo | null> {
  if (!checkIfConnectedToInternet()) return null;

  try {
    const url = new URL(`/artist/${encodeURIComponent(deezerArtistId)}`, DEEZER_BASE_URL);
    const res = await fetchWithTimeout(url);
    if (!res.ok) return null;

    const data = (await res.json()) as DeezerArtistInfo & {
      error?: { code?: number; message?: string };
    };

    if (data.error) {
      if (data.error.code === 4) {
        logger.warn('Deezer API quota limit exceeded during artist lookup', { deezerArtistId });
      } else {
        logger.debug('Deezer API returned error for artist ID', {
          deezerArtistId,
          error: data.error
        });
      }
      return null;
    }

    return data;
  } catch (error) {
    logger.debug('Failed to fetch Deezer artist by ID', { deezerArtistId, error });
    return null;
  }
}

const getArtistInfoFromDeezer = async (artistName: string): Promise<DeezerArtistInfo[]> => {
  const isConnectedToInternet = checkIfConnectedToInternet();
  if (isConnectedToInternet) {
    try {
      const url = new URL('/search/artist', DEEZER_BASE_URL);
      url.searchParams.set('q', encodeURIComponent(artistName.trim()));

      const res = await net.fetch(url.toString());
      if (res.ok) {
        const data = (await res.json()) as DeezerArtistInfoApi;
        if (data.total > 0) return data.data;

        logger.info('No matching artists results on Deezer', { artistName });
        return [];
      }
      await res.body?.cancel().catch(() => {});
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

const extractValidDeezerArtworks = (
  artistInfo: DeezerArtistInfo
): OnlineArtistArtworks | undefined => {
  const picture_xl = getAValidDeezerArtistImage(artistInfo?.picture_xl);
  const picture_small = getAValidDeezerArtistImage(
    artistInfo?.picture_small ||
      artistInfo?.picture_medium ||
      artistInfo?.picture_big ||
      artistInfo?.picture_xl
  );
  const picture_medium = getAValidDeezerArtistImage(
    artistInfo?.picture_medium ||
      artistInfo?.picture_big ||
      artistInfo?.picture_xl ||
      artistInfo?.picture_small
  );

  if (picture_small && picture_medium) {
    return { picture_small, picture_medium, picture_xl };
  }
  return undefined;
};

const pickBestDeezerMatch = (
  artistName: string,
  candidates: DeezerArtistInfo[]
): { candidate: DeezerArtistInfo; artworks: OnlineArtistArtworks } | undefined => {
  const validCandidates = candidates
    .map((candidate) => ({ candidate, artworks: extractValidDeezerArtworks(candidate) }))
    .filter((entry): entry is { candidate: DeezerArtistInfo; artworks: OnlineArtistArtworks } =>
      Boolean(entry.artworks)
    );

  if (validCandidates.length === 0) return undefined;
  if (validCandidates.length === 1) return validCandidates[0];

  const normalizedTarget = artistName.trim().toLowerCase();
  const closestByName = stringSimilarity(
    artistName,
    validCandidates.map((entry) => entry.candidate) as unknown as Record<string, unknown>[],
    {
      caseSensitive: false,
      matchPath: ['name'],
      returnType: ReturnTypeEnums.ALL_SORTED_MATCHES
    }
  ) as unknown as DeezerArtistInfo[];

  const rankMap = new Map<number, number>();
  closestByName.forEach((item, index) => rankMap.set(item.id, index));

  validCandidates.sort((a, b) => {
    const aExact = a.candidate.name.trim().toLowerCase() === normalizedTarget ? 0 : 1;
    const bExact = b.candidate.name.trim().toLowerCase() === normalizedTarget ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;

    const aRank = rankMap.get(a.candidate.id) ?? Number.MAX_SAFE_INTEGER;
    const bRank = rankMap.get(b.candidate.id) ?? Number.MAX_SAFE_INTEGER;
    if (aRank !== bRank) return aRank - bRank;

    return (Number(b.candidate.nb_fan) || 0) - (Number(a.candidate.nb_fan) || 0);
  });

  return validCandidates[0];
};

const getArtistArtworksFromNet = async (artist: SavableArtist) => {
  if (artist.onlineArtworkPaths) return artist.onlineArtworkPaths;
  const isConnectedToInternet = checkIfConnectedToInternet();

  if (isConnectedToInternet) {
    if (artist.mbid) {
      const deezerIds = await getDeezerArtistIdsFromMusicBrainz(artist.mbid);
      if (deezerIds.length > 0) {
        const settled = await Promise.allSettled(
          deezerIds.map((id) => getArtistInfoFromDeezerById(id))
        );
        const candidates = settled
          .filter(
            (r): r is PromiseFulfilledResult<DeezerArtistInfo | null> => r.status === 'fulfilled'
          )
          .map((r) => r.value)
          .filter((v): v is DeezerArtistInfo => Boolean(v));

        const bestMatch = pickBestDeezerMatch(artist.name, candidates);
        if (bestMatch) {
          logger.debug('Resolved Deezer artist artworks via MusicBrainz MBID', {
            artistId: artist.artistId,
            mbid: artist.mbid,
            deezerArtistId: bestMatch.candidate.id
          });
          return bestMatch.artworks;
        }
      }
    }

    const info = await getArtistInfoFromDeezer(artist.name);
    if (info.length > 0) {
      const bestMatch = pickBestDeezerMatch(artist.name, info);
      if (bestMatch) return bestMatch.artworks;

      logger.debug(`Artist artwork for ${artist.artistId} from deezer is a placeholder image.`, {
        count: info.length
      });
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
      dataUpdateEvent('artists/artworks', [artistId]);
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
