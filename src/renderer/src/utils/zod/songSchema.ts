import { songFilterTypes, songSortTypes } from '@renderer/components/SongsPage/SongOptions';
import { z } from 'zod';

import { baseInfoPageSearchParamsSchema } from './baseInfoPageSearchParamsSchema';

export const songSortSchema = z.enum(songSortTypes);
export const songFilterSchema = z.enum(songFilterTypes);

export const songSearchSchema = baseInfoPageSearchParamsSchema.extend({
  sortingOrder: songSortSchema.optional(),
  filteringOrder: songFilterSchema.optional()
});

export type SongSearchSchema = z.infer<typeof songSearchSchema>;

export const resolveSongSortOrder = (
  urlSort: SongSortTypes | undefined,
  persistedSort: unknown,
  fallback: SongSortTypes = 'aToZ'
): SongSortTypes => {
  if (urlSort) return urlSort;
  const parsed = songSortSchema.safeParse(persistedSort);
  return parsed.success ? parsed.data : fallback;
};

export const resolveSongFilterOrder = (
  urlFilter: SongFilterTypes | undefined,
  persistedFilter: unknown,
  fallback: SongFilterTypes = 'notSelected'
): SongFilterTypes => {
  if (urlFilter) return urlFilter;
  const parsed = songFilterSchema.safeParse(persistedFilter);
  return parsed.success ? parsed.data : fallback;
};
