import { swatchTypeEnum } from '@db/schema';
import { db } from '@main/db/db';
import { createArtworkPalette, getLowResArtworksWithoutPalettes } from '@main/db/queries/palettes';
import generateCoverBuffer from '@main/parseSong/generateCoverBuffer';

import roundTo from '../../common/roundTo';
import logger from '../logger';
import { dataUpdateEvent, sendMessageToRenderer } from '../main';
import { timeEnd, timeStart } from '../utils/measureTimeUsage';
import { generateRandomId } from '../utils/randomId';
import { generatePaletteInWorker } from '../workers/songParseWorkerPool';

const PALETTE_COMMIT_BATCH_SIZE = 50;

export const DEFAULT_SONG_PALETTE: PaletteData = {
  paletteId: 'DEFAULT_PALETTE',
  DarkMuted: {
    hex: '#104888',
    hsl: [0.589, 0.789, 0.3],
    population: 0
  },
  DarkVibrant: {
    hex: '#0d3e76',
    hsl: [0.589, 0.789, 0.26],
    population: 0
  },
  LightMuted: {
    hex: '#154383',
    hsl: [0.597, 0.716, 0.3],
    population: 0
  },
  LightVibrant: {
    hex: '#8cb4ec',
    hsl: [0.597, 0.716, 0.737],
    population: 8
  },
  Muted: {
    hex: '#104888',
    hsl: [0.589, 0.789, 0.3],
    population: 0
  },
  Vibrant: {
    hex: '#3c8ce8',
    hsl: [0.589, 0.789, 0.576],
    population: 2
  }
};

const generatePalette = async (artwork?: Buffer | string): Promise<PaletteData | undefined> => {
  if (artwork) {
    const { Vibrant } = await import('node-vibrant/node');
    const palette = await Vibrant.from(artwork)
      .getPalette()
      .catch((error) => {
        logger.error(`Failed to parse a song artwork to get a color palette.`, {
          error
        });
      });

    if (palette) {
      const generatePaletteSwatch = <T extends typeof palette.DarkMuted>(
        nodeVibrantSwatch: T
      ): NodeVibrantPaletteSwatch | undefined => {
        if (nodeVibrantSwatch && Array.isArray(nodeVibrantSwatch.hsl)) {
          const [h, s, l] = nodeVibrantSwatch.hsl;

          const data: NodeVibrantPaletteSwatch = {
            population: nodeVibrantSwatch.population,
            hex: nodeVibrantSwatch.hex,
            hsl: [roundTo(h, 3), roundTo(s, 3), roundTo(l, 3)]
          };

          return data;
        }
        return undefined;
      };

      const outputPalette: PaletteData = {
        paletteId: generateRandomId(),
        Vibrant: generatePaletteSwatch(palette.Vibrant),
        LightVibrant: generatePaletteSwatch(palette.LightVibrant),
        DarkVibrant: generatePaletteSwatch(palette.DarkVibrant),
        Muted: generatePaletteSwatch(palette.Muted),
        LightMuted: generatePaletteSwatch(palette.LightMuted),
        DarkMuted: generatePaletteSwatch(palette.DarkMuted)
      };

      return outputPalette;
    }
    logger.warn('Generated artwork palette empty.');
    return undefined;
  }
  logger.warn('Empty input to generate a palette.');
  return DEFAULT_SONG_PALETTE;
};

const generatePalettesForSongs = async () => {
  const artworks = await getLowResArtworksWithoutPalettes();

  if (artworks.length === 0) return;

  const missingPalettes = artworks.filter((artwork) => !artwork.paletteId);
  const noOfNoPaletteArtworks = missingPalettes.length;

  if (noOfNoPaletteArtworks === 0) {
    sendMessageToRenderer({ messageCode: 'NO_MORE_SONG_PALETTES' });
    return;
  }

  const start = timeStart();
  let completedCount = 0;
  let lastReportedCount = 0;
  let pendingCommits: { artworkId: number; palette: PaletteData }[] = [];

  const flushPendingPalettes = async () => {
    if (pendingCommits.length === 0) return;
    const batch = pendingCommits;
    pendingCommits = [];

    await db.transaction(async (trx) => {
      for (const entry of batch) {
        await savePalette(entry.artworkId, entry.palette, trx);
      }
    });

    lastReportedCount = completedCount;
    sendMessageToRenderer({
      messageCode: 'SONG_PALETTE_GENERATING_PROCESS_UPDATE',
      data: { total: noOfNoPaletteArtworks, value: completedCount }
    });
  };

  // Compute all palettes in parallel across worker threads without holding a PGlite transaction open.
  const results = await Promise.allSettled(
    missingPalettes.map(async (artwork) => {
      let palette: PaletteData | undefined;
      try {
        const res = await generatePaletteInWorker(artwork.path);
        palette = res.palette;
      } catch (error) {
        logger.debug('Worker palette generation failed; falling back to main thread.', {
          error,
          artworkPath: artwork.path
        });
        const buffer = await generateCoverBuffer(artwork.path, false);
        palette = await generatePalette(buffer);
      }
      return { artworkId: artwork.id, palette };
    })
  );

  for (const result of results) {
    completedCount += 1;
    if (result.status === 'fulfilled' && result.value.palette) {
      pendingCommits.push({
        artworkId: result.value.artworkId,
        palette: result.value.palette
      });
    }
    if (pendingCommits.length >= PALETTE_COMMIT_BATCH_SIZE) {
      await flushPendingPalettes();
    }
  }
  await flushPendingPalettes();

  if (completedCount > lastReportedCount) {
    sendMessageToRenderer({
      messageCode: 'SONG_PALETTE_GENERATING_PROCESS_UPDATE',
      data: { total: noOfNoPaletteArtworks, value: completedCount }
    });
  }

  timeEnd(start, 'Time to finish generating palettes');
  dataUpdateEvent('songs/palette');
};

export const savePalette = async (
  artworkId: number,
  palette: PaletteData | undefined,
  trx: DBTransaction
) => {
  if (palette) {
    const swatches: Parameters<typeof createArtworkPalette>[0]['swatches'] = [];

    const swatchTypes: {
      key: keyof typeof palette;
      label: (typeof swatchTypeEnum.enumValues)[number];
    }[] = [
      { key: 'DarkVibrant', label: 'DARK_VIBRANT' },
      { key: 'LightVibrant', label: 'LIGHT_VIBRANT' },
      { key: 'DarkMuted', label: 'DARK_MUTED' },
      { key: 'LightMuted', label: 'LIGHT_MUTED' },
      { key: 'Muted', label: 'MUTED' },
      { key: 'Vibrant', label: 'VIBRANT' }
    ];

    swatchTypes.forEach(({ key, label }) => {
      const swatch = palette[key];

      if (swatch && typeof swatch === 'object') {
        swatches.push({
          hex: swatch.hex,
          hsl: {
            h: swatch.hsl[0],
            s: swatch.hsl[1],
            l: swatch.hsl[2]
          },
          population: swatch.population,
          swatchType: label
        });
      }
    });

    await createArtworkPalette({ artworkId, swatches }, trx);
  }
};

export const generatePalettes = async () => {
  try {
    await generatePalettesForSongs();
  } catch (error) {
    logger.error('Failed to generate palettes for songs.', { error });
  }
};

export default generatePalette;
