// import path from 'path';
import { join as joinPath } from 'node:path/posix';
import { platform } from 'process';

import { artworks as artworksSchema } from '@db/schema';

import albumCoverImage from '../../renderer/src/assets/images/webp/album_cover_default.webp?asset';
import artistCoverImage from '../../renderer/src/assets/images/webp/artist_cover_default.webp?asset';
import favoritesPlaylistCoverImage from '../../renderer/src/assets/images/webp/favorites-playlist-icon.webp?asset';
import historyPlaylistCoverImage from '../../renderer/src/assets/images/webp/history-playlist-icon.webp?asset';
import playlistCoverImage from '../../renderer/src/assets/images/webp/playlist_cover_default.webp?asset';
import songCoverImage from '../../renderer/src/assets/images/webp/song_cover_default.webp?asset';
import { DEFAULT_ARTWORK_SAVE_LOCATION, DEFAULT_FILE_URL } from '../filesystem';

let timestamps = {
  songs: Date.now(),
  songArtworks: Date.now(),
  artistArtworks: Date.now(),
  albumArtworks: Date.now(),
  playlistArtworks: Date.now(),
  genreArtworks: Date.now()
};

export const resetArtworkCache = (type: keyof typeof timestamps | 'all') => {
  const now = Date.now();
  if (type === 'all') {
    timestamps = {
      songs: now,
      songArtworks: now,
      artistArtworks: now,
      albumArtworks: now,
      playlistArtworks: now,
      genreArtworks: now
    };
  } else timestamps[type] = now;
  return now;
};

const DEFAULT_ARTWORK_ASSETS = [
  songCoverImage,
  albumCoverImage,
  artistCoverImage,
  playlistCoverImage,
  favoritesPlaylistCoverImage,
  historyPlaylistCoverImage
];

const PROTOCOL_PREFIX_REGEX = /^nora:[/\\]{1,2}localfiles[/\\]{1,2}/i;

const encodeFilePathForProtocol = (filePath: string): string => {
  const normalizedPath = filePath.replaceAll('\\', '/').replace(/^\/+/, '');
  return normalizedPath
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment).replace(/%3A/gi, ':'))
    .join('/');
};

const safeDecodeURIComponent = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export const removeDefaultAppProtocolFromFilePath = (
  filePath: string,
  currentPlatform: NodeJS.Platform = platform
) => {
  if (PROTOCOL_PREFIX_REGEX.test(filePath)) {
    const queryIndex = filePath.indexOf('?');
    const pathWithoutQuery = queryIndex !== -1 ? filePath.slice(0, queryIndex) : filePath;
    const strippedPath = pathWithoutQuery.replace(PROTOCOL_PREFIX_REGEX, '');
    const decodedPath = safeDecodeURIComponent(strippedPath);

    if (currentPlatform === 'linux' || currentPlatform === 'darwin') {
      return decodedPath ? (decodedPath.startsWith('/') ? decodedPath : `/${decodedPath}`) : '';
    }
    return decodedPath;
  }

  if (filePath.startsWith('?')) return '';

  if (currentPlatform === 'linux' || currentPlatform === 'darwin') {
    return filePath ? (filePath.startsWith('/') ? filePath : `/${filePath}`) : '';
  }
  return filePath;
};

const resolveProtocolPath = (useProtocol: boolean, ...segments: string[]): string => {
  const joined = joinPath(...segments);
  return useProtocol ? addDefaultAppProtocolToFilePath(joined) : joined;
};

const normalizeAssetComparisonPath = (targetPath: string): string => {
  const withoutProtocol = removeDefaultAppProtocolFromFilePath(targetPath, platform);
  const normalized = withoutProtocol.replaceAll('\\', '/').replace(/^\/+/, '/');
  return platform === 'win32' ? normalized.toLowerCase() : normalized;
};

export const isDefaultArtworkPath = (targetPath: string): boolean => {
  const normalizedTarget = normalizeAssetComparisonPath(targetPath);
  return DEFAULT_ARTWORK_ASSETS.some(
    (assetPath) => normalizeAssetComparisonPath(assetPath) === normalizedTarget
  );
};

export const resolveSongFilePath = (songPath: string, resetCache = true, sendRealPath = false) => {
  if (resetCache) resetArtworkCache('songs');

  if (sendRealPath) return songPath;

  const timestampStr = `?ts=${timestamps.songs}`;
  return addDefaultAppProtocolToFilePath(songPath) + timestampStr;
};

export const getSongArtworkPath = (
  id: number,
  isArtworkAvailable = true,
  resetCache = false,
  sendRealPath = false
): ArtworkPaths => {
  if (resetCache) resetArtworkCache('songArtworks');

  const useProtocol = !sendRealPath;
  const timestampStr = sendRealPath ? '' : `?ts=${timestamps.songArtworks}`;

  if (isArtworkAvailable) {
    return {
      isDefaultArtwork: !isArtworkAvailable,
      artworkPath:
        resolveProtocolPath(useProtocol, DEFAULT_ARTWORK_SAVE_LOCATION, `${id}.webp`) +
        timestampStr,
      optimizedArtworkPath:
        resolveProtocolPath(useProtocol, DEFAULT_ARTWORK_SAVE_LOCATION, `${id}-optimized.webp`) +
        timestampStr
    };
  }
  const defaultPath = resolveProtocolPath(useProtocol, songCoverImage) + timestampStr;
  return {
    isDefaultArtwork: !isArtworkAvailable,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const parseSongArtworks = (
  artworks: (typeof artworksSchema.$inferSelect)[],
  resetCache = false,
  sendRealPath = false
): ArtworkPaths => {
  if (resetCache) resetArtworkCache('songArtworks');

  const useProtocol = !sendRealPath;
  const timestampStr = sendRealPath ? '' : `?ts=${timestamps.songArtworks}`;
  const isArtworkAvailable = artworks.length > 0;

  if (isArtworkAvailable) {
    const highResImage = artworks.find((artwork) => artwork.width >= 500 && artwork.height >= 500);
    const lowResImage = artworks.find((artwork) => artwork.width < 500 && artwork.height < 500);

    if (highResImage && lowResImage) {
      return {
        isDefaultArtwork:
          isDefaultArtworkPath(highResImage.path) || isDefaultArtworkPath(lowResImage.path),
        artworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr,
        optimizedArtworkPath: resolveProtocolPath(useProtocol, lowResImage.path) + timestampStr
      };
    }
  }

  const defaultPath = resolveProtocolPath(useProtocol, songCoverImage) + timestampStr;
  return {
    isDefaultArtwork: true,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const getArtistArtworkPath = (artworkName?: string, resetCache = false): ArtworkPaths => {
  if (resetCache) resetArtworkCache('artistArtworks');

  const timestampStr = `?ts=${timestamps.artistArtworks}`;

  if (artworkName) {
    return {
      isDefaultArtwork: !artworkName,
      artworkPath:
        resolveProtocolPath(true, DEFAULT_ARTWORK_SAVE_LOCATION, `${artworkName}`) + timestampStr,
      optimizedArtworkPath:
        resolveProtocolPath(
          true,
          DEFAULT_ARTWORK_SAVE_LOCATION,
          `${artworkName.replace(/\.webp^/, '-optimized.webp')}`
        ) + timestampStr
    };
  }
  const defaultPath = resolveProtocolPath(true, artistCoverImage);
  return {
    isDefaultArtwork: !artworkName,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const parseArtistArtworks = (
  artworks: (typeof artworksSchema.$inferSelect)[],
  resetCache = false,
  sendRealPath = false
): ArtworkPaths => {
  if (resetCache) resetArtworkCache('artistArtworks');

  const useProtocol = !sendRealPath;
  const timestampStr = sendRealPath ? '' : `?ts=${timestamps.artistArtworks}`;
  const isArtworkAvailable = artworks.length > 0;

  if (isArtworkAvailable) {
    const highResImage = artworks.find((artwork) => artwork.width >= 500 && artwork.height >= 500);

    if (highResImage) {
      return {
        isDefaultArtwork: isDefaultArtworkPath(highResImage.path),
        artworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr,
        optimizedArtworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr
      };
    }
  }

  const defaultPath = resolveProtocolPath(useProtocol, artistCoverImage) + timestampStr;
  return {
    isDefaultArtwork: true,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const parseArtistOnlineArtworks = (
  artworks: (typeof artworksSchema.$inferSelect)[] | undefined
): OnlineArtistArtworks | undefined => {
  if (!artworks) return undefined;

  const remoteArtworks = artworks.filter((artwork) => artwork.source === 'REMOTE');
  const highResImage = remoteArtworks.find(
    (artwork) => artwork.width >= 500 && artwork.height >= 500
  );
  const mediumResImage = remoteArtworks.find(
    (artwork) =>
      artwork.width >= 200 && artwork.width < 500 && artwork.height >= 200 && artwork.height < 500
  );
  const lowResImage = remoteArtworks.find(
    (artwork) =>
      artwork.width >= 50 && artwork.width < 200 && artwork.height >= 50 && artwork.height < 200
  );

  const fallback = mediumResImage?.path || highResImage?.path || lowResImage?.path;
  if (fallback) {
    return {
      picture_xl: highResImage?.path,
      picture_medium: mediumResImage?.path || fallback,
      picture_small: lowResImage?.path || fallback
    };
  }
  return undefined;
};

export const getAlbumArtworkPath = (artworkName?: string, resetCache = false): ArtworkPaths => {
  if (resetCache) resetArtworkCache('albumArtworks');

  const timestampStr = `?ts=${timestamps.albumArtworks}`;

  if (artworkName) {
    return {
      isDefaultArtwork: !artworkName,
      artworkPath:
        resolveProtocolPath(true, DEFAULT_ARTWORK_SAVE_LOCATION, `${artworkName}`) + timestampStr,
      optimizedArtworkPath:
        resolveProtocolPath(
          true,
          DEFAULT_ARTWORK_SAVE_LOCATION,
          `${artworkName.replace(/\.webp^/, '-optimized.webp')}`
        ) + timestampStr
    };
  }
  const defaultPath = resolveProtocolPath(true, albumCoverImage);
  return {
    isDefaultArtwork: !artworkName,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const parseAlbumArtworks = (
  artworks: (typeof artworksSchema.$inferSelect)[],
  resetCache = false,
  sendRealPath = false
): ArtworkPaths => {
  if (resetCache) resetArtworkCache('albumArtworks');

  const useProtocol = !sendRealPath;
  const timestampStr = sendRealPath ? '' : `?ts=${timestamps.albumArtworks}`;
  const isArtworkAvailable = artworks.length > 0;

  if (isArtworkAvailable) {
    const highResImage = artworks.find((artwork) => artwork.width >= 500 && artwork.height >= 500);

    if (highResImage) {
      return {
        isDefaultArtwork: isDefaultArtworkPath(highResImage.path),
        artworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr,
        optimizedArtworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr
      };
    }
  }

  const defaultPath = resolveProtocolPath(useProtocol, albumCoverImage) + timestampStr;
  return {
    isDefaultArtwork: true,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const getGenreArtworkPath = (artworkName?: string, resetCache = false): ArtworkPaths => {
  if (resetCache) resetArtworkCache('genreArtworks');

  const timestampStr = `?ts=${timestamps.genreArtworks}`;

  if (artworkName) {
    return {
      isDefaultArtwork: !artworkName,
      artworkPath:
        resolveProtocolPath(true, DEFAULT_ARTWORK_SAVE_LOCATION, `${artworkName}`) + timestampStr,
      optimizedArtworkPath:
        resolveProtocolPath(
          true,
          DEFAULT_ARTWORK_SAVE_LOCATION,
          `${artworkName.replace(/\.webp^/, '-optimized.webp')}`
        ) + timestampStr
    };
  }
  const defaultPath = resolveProtocolPath(true, songCoverImage);
  return {
    isDefaultArtwork: !artworkName,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const parseGenreArtworks = (
  artworks: (typeof artworksSchema.$inferSelect)[],
  resetCache = false,
  sendRealPath = false
): ArtworkPaths => {
  if (resetCache) resetArtworkCache('genreArtworks');

  const useProtocol = !sendRealPath;
  const timestampStr = sendRealPath ? '' : `?ts=${timestamps.genreArtworks}`;
  const isArtworkAvailable = artworks.length > 0;

  if (isArtworkAvailable) {
    const highResImage = artworks.find((artwork) => artwork.width >= 500 && artwork.height >= 500);

    if (highResImage) {
      return {
        isDefaultArtwork: isDefaultArtworkPath(highResImage.path),
        artworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr,
        optimizedArtworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr
      };
    }
  }

  const defaultPath = resolveProtocolPath(useProtocol, songCoverImage) + timestampStr;
  return {
    isDefaultArtwork: true,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const getPlaylistArtworkPath = (
  playlistId: number | 'History' | 'Favorites',
  isArtworkAvailable: boolean,
  resetCache = false
): ArtworkPaths => {
  if (resetCache) resetArtworkCache('playlistArtworks');

  const timestampStr = `?ts=${timestamps.playlistArtworks}`;

  const artworkPath =
    playlistId === 'History'
      ? resolveProtocolPath(true, historyPlaylistCoverImage) + timestampStr
      : playlistId === 'Favorites'
        ? resolveProtocolPath(true, favoritesPlaylistCoverImage) + timestampStr
        : isArtworkAvailable
          ? resolveProtocolPath(true, DEFAULT_ARTWORK_SAVE_LOCATION, `${playlistId}.webp`) +
            timestampStr
          : resolveProtocolPath(true, playlistCoverImage) + timestampStr;
  return {
    isDefaultArtwork: !isArtworkAvailable,
    artworkPath,
    optimizedArtworkPath: artworkPath
  };
};

export const parsePlaylistArtworks = (
  artworks: (typeof artworksSchema.$inferSelect)[],
  resetCache = false,
  sendRealPath = false
): ArtworkPaths => {
  if (resetCache) resetArtworkCache('playlistArtworks');

  const useProtocol = !sendRealPath;
  const timestampStr = sendRealPath ? '' : `?ts=${timestamps.playlistArtworks}`;
  const isArtworkAvailable = artworks.length > 0;

  if (isArtworkAvailable) {
    const highResImage = artworks.find((artwork) => artwork.width >= 500 && artwork.height >= 500);

    if (highResImage) {
      return {
        isDefaultArtwork: isDefaultArtworkPath(highResImage.path),
        artworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr,
        optimizedArtworkPath: resolveProtocolPath(useProtocol, highResImage.path) + timestampStr
      };
    }
  }

  const defaultPath = resolveProtocolPath(useProtocol, playlistCoverImage) + timestampStr;
  return {
    isDefaultArtwork: true,
    artworkPath: defaultPath,
    optimizedArtworkPath: defaultPath
  };
};

export const addDefaultAppProtocolToFilePath = (filePath: string) => {
  const rawPath = PROTOCOL_PREFIX_REGEX.test(filePath)
    ? removeDefaultAppProtocolFromFilePath(filePath)
    : filePath;
  return `${DEFAULT_FILE_URL}${encodeFilePathForProtocol(rawPath)}`;
};
