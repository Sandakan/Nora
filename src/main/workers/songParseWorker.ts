import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { parentPort, threadId } from 'worker_threads';

import { normalizeGenres } from '@common/normalizeGenres';
import { File } from 'node-taglib-sharp';
import { Vibrant } from 'node-vibrant/node';
import sharp from 'sharp';

import type {
  GeneratePaletteWorkerPayload,
  GeneratePaletteWorkerRequest,
  ParsedSongWorkerPayload,
  ParseSongWorkerRequest,
  SerializedWorkerError,
  WorkerArtworkResult,
  WorkerRequest,
  WorkerResponse
} from './parseWorkerTypes.ts';

const roundTo = (value: number, decimalPlaces = 1): number => {
  if (decimalPlaces === 0) return value;
  const pow = 10 ** decimalPlaces;
  const val = parseFloat((value * pow).toFixed(decimalPlaces - 1));
  return parseFloat((Math.round(val) / pow).toFixed(decimalPlaces)) * 1;
};

const OPTIMIZED_ARTWORK_SIZE = 50;
const OPTIMIZED_ARTWORK_WEBP_OPTIONS = { quality: 50, effort: 0 } as const;
const FULL_RES_ARTWORK_MAX_SIZE = 1000;
const FULL_RES_ARTWORK_WEBP_OPTIONS = { effort: 0 } as const;
const ARTWORK_HASH_LENGTH = 16;
const ARTIST_SEPARATOR_REGEX = /[,&]/gm;

sharp.cache({ memory: 15, files: 0, items: 20 });
sharp.concurrency(1);

const computeArtworkHash = (buffer: Buffer | Uint8Array): string =>
  crypto.createHash('sha256').update(buffer).digest('hex').slice(0, ARTWORK_HASH_LENGTH);

const getArtistNames = (artists?: string): string[] => {
  if (!artists) return [];
  return artists
    .split(ARTIST_SEPARATOR_REGEX)
    .map((artist) => artist.trim())
    .filter((artist) => artist.length > 0);
};

const getFixedDuration = (duration?: number): number => {
  if (typeof duration === 'number' && Number.isFinite(duration)) {
    return parseFloat(duration.toFixed(2));
  }
  return 0;
};

const fileExists = async (filePath: string): Promise<boolean> => {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
};

const writeFileAtomically = async (tempPath: string, finalPath: string): Promise<boolean> => {
  try {
    await fs.rename(tempPath, finalPath);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (
      (code === 'EEXIST' || code === 'EPERM' || code === 'EBUSY') &&
      (await fileExists(finalPath))
    ) {
      await fs.unlink(tempPath).catch(() => undefined);
      return false;
    }
    await fs.unlink(tempPath).catch(() => undefined);
    throw error;
  }
};

const toPaletteSwatch = (
  swatch: { population: number; hex: string; hsl: [number, number, number] } | null | undefined
): NodeVibrantPaletteSwatch | undefined => {
  if (!swatch || !Array.isArray(swatch.hsl)) return undefined;
  const [h, s, l] = swatch.hsl;
  return {
    population: swatch.population,
    hex: swatch.hex,
    hsl: [roundTo(h, 3), roundTo(s, 3), roundTo(l, 3)]
  };
};

const extractPaletteFromPngBuffer = async (pngBuffer: Buffer): Promise<PaletteData | undefined> => {
  try {
    const palette = await Vibrant.from(pngBuffer).getPalette();
    if (!palette) return undefined;
    return {
      paletteId: crypto.randomBytes(6).toString('hex'),
      Vibrant: toPaletteSwatch(palette.Vibrant),
      LightVibrant: toPaletteSwatch(palette.LightVibrant),
      DarkVibrant: toPaletteSwatch(palette.DarkVibrant),
      Muted: toPaletteSwatch(palette.Muted),
      LightMuted: toPaletteSwatch(palette.LightMuted),
      DarkMuted: toPaletteSwatch(palette.DarkMuted)
    };
  } catch {
    return undefined;
  }
};

const ensureArtworkDir = async (artworkSaveDir: string): Promise<void> => {
  await fs.mkdir(artworkSaveDir, { recursive: true });
};

const processArtworkAndPalette = async (
  pictureBytes: Uint8Array | undefined,
  artworkSaveDir: string,
  taskId: number
): Promise<{ artwork: WorkerArtworkResult; palette?: PaletteData }> => {
  if (!pictureBytes || pictureBytes.length === 0) {
    return { artwork: { kind: 'default' } };
  }

  const hash = computeArtworkHash(pictureBytes);
  const realArtworkPath = path.join(artworkSaveDir, `${hash}.webp`);
  const realOptimizedArtworkPath = path.join(artworkSaveDir, `${hash}-optimized.webp`);

  const [fullExists, optExists] = await Promise.all([
    fileExists(realArtworkPath),
    fileExists(realOptimizedArtworkPath)
  ]);

  if (fullExists && optExists) {
    return {
      artwork: {
        kind: 'hashed',
        hash,
        realArtworkPath,
        realOptimizedArtworkPath,
        wasNewlyWritten: false,
        newlyWrittenPaths: []
      }
    };
  }

  const uniqueSuffix = `${process.pid}.${threadId}.${taskId}`;
  const tempFullPath = path.join(artworkSaveDir, `${hash}.${uniqueSuffix}.tmp.webp`);
  const tempOptPath = path.join(artworkSaveDir, `${hash}.${uniqueSuffix}-optimized.tmp.webp`);

  try {
    await ensureArtworkDir(artworkSaveDir);

    const pipeline = sharp(pictureBytes, { animated: true });

    const optimizedWrite = optExists
      ? Promise.resolve(null)
      : pipeline
          .clone()
          .resize(OPTIMIZED_ARTWORK_SIZE, OPTIMIZED_ARTWORK_SIZE)
          .webp(OPTIMIZED_ARTWORK_WEBP_OPTIONS)
          .toFile(tempOptPath);

    const fullResWrite = fullExists
      ? Promise.resolve(null)
      : pipeline
          .clone()
          .resize(FULL_RES_ARTWORK_MAX_SIZE, FULL_RES_ARTWORK_MAX_SIZE, {
            fit: 'inside',
            withoutEnlargement: true
          })
          .webp(FULL_RES_ARTWORK_WEBP_OPTIONS)
          .toFile(tempFullPath);

    // Fuse palette extraction from the same in-memory decoded image to avoid re-reading/re-decoding WebP.
    const palettePngPromise = pipeline
      .clone()
      .resize(OPTIMIZED_ARTWORK_SIZE, OPTIMIZED_ARTWORK_SIZE)
      .png()
      .toBuffer();

    const [optResult, fullResult, pngResult] = await Promise.allSettled([
      optimizedWrite,
      fullResWrite,
      palettePngPromise
    ]);

    if (optResult.status === 'rejected' || fullResult.status === 'rejected') {
      await Promise.allSettled([
        fs.unlink(tempOptPath).catch(() => undefined),
        fs.unlink(tempFullPath).catch(() => undefined)
      ]);
      return { artwork: { kind: 'default' } };
    }

    const [wroteOpt, wroteFull] = await Promise.all([
      optExists
        ? Promise.resolve(false)
        : writeFileAtomically(tempOptPath, realOptimizedArtworkPath),
      fullExists ? Promise.resolve(false) : writeFileAtomically(tempFullPath, realArtworkPath)
    ]);

    const newlyWrittenPaths: string[] = [];
    if (wroteFull) newlyWrittenPaths.push(realArtworkPath);
    if (wroteOpt) newlyWrittenPaths.push(realOptimizedArtworkPath);

    const palette =
      pngResult.status === 'fulfilled'
        ? await extractPaletteFromPngBuffer(pngResult.value)
        : undefined;

    return {
      artwork: {
        kind: 'hashed',
        hash,
        realArtworkPath,
        realOptimizedArtworkPath,
        wasNewlyWritten: newlyWrittenPaths.length > 0,
        newlyWrittenPaths
      },
      palette
    };
  } catch {
    await Promise.allSettled([
      fs.unlink(tempOptPath).catch(() => undefined),
      fs.unlink(tempFullPath).catch(() => undefined)
    ]);
    return { artwork: { kind: 'default' } };
  }
};

const handleParseSong = async (req: ParseSongWorkerRequest): Promise<ParsedSongWorkerPayload> => {
  const stats = await fs.stat(req.songPath);
  const file = File.createFromPath(req.songPath);

  try {
    const metadata = file.tag;
    if (!metadata) {
      throw new Error(`No metadata tags found for '${req.songPath}'.`);
    }

    const songTitle =
      metadata.title || path.basename(req.songPath, path.extname(req.songPath)) || 'Unknown Title';

    const pictureBytes = metadata.pictures?.at(0)
      ? metadata.pictures[0].data.toByteArray()
      : undefined;

    const { artwork, palette } = await processArtworkAndPalette(
      pictureBytes,
      req.artworkSaveDir,
      req.id
    );

    const artists = getArtistNames(metadata.performers.join(', '));
    const albumArtists = getArtistNames(metadata.albumArtists.join(', '));
    const album = metadata.album || undefined;
    const genres = normalizeGenres(metadata.genres);

    return {
      songPath: req.songPath,
      songInfo: {
        title: songTitle,
        duration: Number(getFixedDuration(file.properties.durationMilliseconds / 1000).toFixed(2)),
        year: metadata.year || undefined,
        path: req.songPath,
        sampleRate: file.properties.audioSampleRate,
        bitRate: file.properties.audioBitrate ? Math.ceil(file.properties.audioBitrate) : undefined,
        noOfChannels: file.properties.audioChannels,
        diskNumber: metadata.disc ?? undefined,
        trackNumber: metadata.track ?? undefined,
        mbid: metadata.musicBrainzTrackId || undefined,
        bpm:
          metadata.beatsPerMinute && metadata.beatsPerMinute > 0
            ? Math.round(metadata.beatsPerMinute)
            : undefined,
        initialKey: metadata.initialKey || undefined,
        replayGainTrackGain: !Number.isNaN(metadata.replayGainTrackGain)
          ? metadata.replayGainTrackGain
          : undefined,
        replayGainTrackPeak: !Number.isNaN(metadata.replayGainTrackPeak)
          ? metadata.replayGainTrackPeak
          : undefined,
        grouping: metadata.grouping || undefined,
        publisher: metadata.publisher || undefined,
        isCompilation: Boolean(metadata.isCompilation),
        bitsPerSample: file.properties.bitsPerSample || undefined,
        isrc: metadata.isrc || undefined,
        fileCreatedAtMs: stats.birthtime.getTime(),
        fileModifiedAtMs: stats.mtime.getTime()
      },
      artists,
      albumArtists,
      album,
      genres,
      albumMbid: metadata.musicBrainzReleaseId || undefined,
      artistMbid: metadata.musicBrainzArtistId || undefined,
      artwork,
      palette
    };
  } finally {
    file.dispose();
  }
};

const handleGeneratePalette = async (
  req: GeneratePaletteWorkerRequest
): Promise<GeneratePaletteWorkerPayload> => {
  const fileBuffer = await fs.readFile(req.artworkPath);
  const pngBuffer =
    path.extname(req.artworkPath).toLowerCase() === '.webp'
      ? await sharp(fileBuffer).png().toBuffer()
      : fileBuffer;
  const palette = await extractPaletteFromPngBuffer(pngBuffer);
  return {
    artworkPath: req.artworkPath,
    palette
  };
};

const serializeError = (error: unknown): SerializedWorkerError => {
  if (error instanceof Error) {
    return {
      message: error.message,
      name: error.name,
      code: (error as NodeJS.ErrnoException).code
    };
  }
  return { message: String(error) };
};

if (parentPort) {
  const port = parentPort;
  port.on('message', (req: WorkerRequest) => {
    const run = async (): Promise<WorkerResponse> => {
      try {
        if (req.type === 'parseSong') {
          const payload = await handleParseSong(req);
          return { id: req.id, ok: true, payload };
        }
        if (req.type === 'generatePalette') {
          const payload = await handleGeneratePalette(req);
          return { id: req.id, ok: true, payload };
        }
        return {
          id: (req as WorkerRequest).id,
          ok: false,
          error: { message: 'Unknown worker request type' }
        };
      } catch (error) {
        return { id: req.id, ok: false, error: serializeError(error) };
      }
    };

    run()
      .then((response) => {
        port.postMessage(response);
      })
      .catch((error) => {
        port.postMessage({ id: req.id, ok: false, error: serializeError(error) });
      });
  });
}
