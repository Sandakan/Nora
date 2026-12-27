import type { songs } from '@main/db/schema';

export interface ParseSongWorkerRequest {
  id: number;
  type: 'parseSong';
  songPath: string;
  artworkSaveDir: string;
  defaultSongCoverPath: string;
}

export interface GeneratePaletteWorkerRequest {
  id: number;
  type: 'generatePalette';
  artworkPath: string;
}

export type WorkerRequest = ParseSongWorkerRequest | GeneratePaletteWorkerRequest;

export type SerializableSongInfo = Omit<
  typeof songs.$inferInsert,
  'folderId' | 'fileCreatedAt' | 'fileModifiedAt'
> & {
  fileCreatedAtMs: number;
  fileModifiedAtMs: number;
};

export interface WorkerArtworkDefault {
  kind: 'default';
}

export interface WorkerArtworkHashed {
  kind: 'hashed';
  hash: string;
  realArtworkPath: string;
  realOptimizedArtworkPath: string;
  wasNewlyWritten: boolean;
  newlyWrittenPaths?: string[];
}

export type WorkerArtworkResult = WorkerArtworkDefault | WorkerArtworkHashed;

export interface ParsedSongWorkerPayload {
  songPath: string;
  songInfo: SerializableSongInfo;
  artists: string[];
  albumArtists: string[];
  album?: string;
  genres: string[];
  albumMbid?: string;
  artistMbid?: string;
  artwork: WorkerArtworkResult;
  palette?: PaletteData;
}

export interface GeneratePaletteWorkerPayload {
  artworkPath: string;
  palette?: PaletteData;
}

export interface SerializedWorkerError {
  message: string;
  name?: string;
  code?: string;
}

export type WorkerResponse =
  | { id: number; ok: true; payload: ParsedSongWorkerPayload | GeneratePaletteWorkerPayload }
  | { id: number; ok: false; error: SerializedWorkerError };

export interface ParsedSongBatchItem {
  payload: ParsedSongWorkerPayload;
  folderId?: number;
}
