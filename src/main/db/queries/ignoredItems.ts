import { and, eq, inArray, sql } from 'drizzle-orm';

import { db } from '../db';
import { createPreparedQuery } from '../prepared';
import { ignoredArtists, ignoredDuplicateMetadata, ignoredFeaturingArtists } from '../schema';

// ============================================================================
// Ignored Artists Queries
// ============================================================================

const getIgnoredArtistsPrepared = createPreparedQuery((client) =>
  client.select().from(ignoredArtists).prepare('ignored_get_artists')
);

const addIgnoredArtistPrepared = createPreparedQuery((client) =>
  client
    .insert(ignoredArtists)
    .values({
      artistId: sql.placeholder('artistId')
    })
    .prepare('ignored_add_artist')
);

const removeIgnoredArtistPrepared = createPreparedQuery((client) =>
  client
    .delete(ignoredArtists)
    .where(eq(ignoredArtists.artistId, sql.placeholder('artistId')))
    .prepare('ignored_remove_artist')
);

const isArtistIgnoredPrepared = createPreparedQuery((client) =>
  client
    .select()
    .from(ignoredArtists)
    .where(eq(ignoredArtists.artistId, sql.placeholder('artistId')))
    .limit(1)
    .prepare('ignored_is_artist_ignored')
);

export const getIgnoredArtists = async () => {
  return getIgnoredArtistsPrepared().execute();
};

export const addIgnoredArtist = async (artistId: number) => {
  await addIgnoredArtistPrepared().execute({ artistId });
};

export const removeIgnoredArtist = async (artistId: number) => {
  await removeIgnoredArtistPrepared().execute({ artistId });
};

export const removeMultipleIgnoredArtists = async (artistIds: number[]) => {
  if (artistIds.length === 0) return;

  await db.delete(ignoredArtists).where(inArray(ignoredArtists.artistId, artistIds));
};

export const isArtistIgnored = async (artistId: number) => {
  const result = await isArtistIgnoredPrepared().execute({ artistId });

  return result.length > 0;
};

// ============================================================================
// Ignored Featuring Artists Queries
// ============================================================================

const getIgnoredFeaturingArtistsPrepared = createPreparedQuery((client) =>
  client.select().from(ignoredFeaturingArtists).prepare('ignored_get_featuring_artists')
);

const addIgnoredFeaturingArtistPrepared = createPreparedQuery((client) =>
  client
    .insert(ignoredFeaturingArtists)
    .values({
      artistId: sql.placeholder('artistId')
    })
    .prepare('ignored_add_featuring_artist')
);

const removeIgnoredFeaturingArtistPrepared = createPreparedQuery((client) =>
  client
    .delete(ignoredFeaturingArtists)
    .where(eq(ignoredFeaturingArtists.artistId, sql.placeholder('artistId')))
    .prepare('ignored_remove_featuring_artist')
);

const isFeaturingArtistIgnoredPrepared = createPreparedQuery((client) =>
  client
    .select()
    .from(ignoredFeaturingArtists)
    .where(eq(ignoredFeaturingArtists.artistId, sql.placeholder('artistId')))
    .limit(1)
    .prepare('ignored_is_featuring_artist_ignored')
);

export const getIgnoredFeaturingArtists = async () => {
  return getIgnoredFeaturingArtistsPrepared().execute();
};

export const addIgnoredFeaturingArtist = async (artistId: number) => {
  await addIgnoredFeaturingArtistPrepared().execute({ artistId });
};

export const removeIgnoredFeaturingArtist = async (artistId: number) => {
  await removeIgnoredFeaturingArtistPrepared().execute({ artistId });
};

export const removeMultipleIgnoredFeaturingArtists = async (artistIds: number[]) => {
  if (artistIds.length === 0) return;

  await db
    .delete(ignoredFeaturingArtists)
    .where(inArray(ignoredFeaturingArtists.artistId, artistIds));
};

export const isFeaturingArtistIgnored = async (artistId: number) => {
  const result = await isFeaturingArtistIgnoredPrepared().execute({ artistId });

  return result.length > 0;
};

// ============================================================================
// Ignored Duplicate Metadata Queries
// ============================================================================

const getIgnoredDuplicateMetadataPrepared = createPreparedQuery((client) =>
  client.select().from(ignoredDuplicateMetadata).prepare('ignored_get_duplicate_metadata')
);

const getIgnoredDuplicatesForGroupPrepared = createPreparedQuery((client) =>
  client
    .select()
    .from(ignoredDuplicateMetadata)
    .where(eq(ignoredDuplicateMetadata.duplicateGroupId, sql.placeholder('duplicateGroupId')))
    .prepare('ignored_get_duplicates_for_group')
);

const addIgnoredDuplicatePrepared = createPreparedQuery((client) =>
  client
    .insert(ignoredDuplicateMetadata)
    .values({
      duplicateGroupId: sql.placeholder('duplicateGroupId'),
      songId: sql.placeholder('songId')
    })
    .onConflictDoNothing()
    .prepare('ignored_add_duplicate')
);

const removeIgnoredDuplicatePrepared = createPreparedQuery((client) =>
  client
    .delete(ignoredDuplicateMetadata)
    .where(
      and(
        eq(ignoredDuplicateMetadata.duplicateGroupId, sql.placeholder('duplicateGroupId')),
        eq(ignoredDuplicateMetadata.songId, sql.placeholder('songId'))
      )
    )
    .prepare('ignored_remove_duplicate')
);

const removeIgnoredDuplicatesForGroupPrepared = createPreparedQuery((client) =>
  client
    .delete(ignoredDuplicateMetadata)
    .where(eq(ignoredDuplicateMetadata.duplicateGroupId, sql.placeholder('duplicateGroupId')))
    .prepare('ignored_remove_duplicates_for_group')
);

export const getIgnoredDuplicateMetadata = async () => {
  return getIgnoredDuplicateMetadataPrepared().execute();
};

export const getIgnoredDuplicatesForGroup = async (duplicateGroupId: string) => {
  return getIgnoredDuplicatesForGroupPrepared().execute({ duplicateGroupId });
};

export const addIgnoredDuplicate = async (duplicateGroupId: string, songId: number) => {
  await addIgnoredDuplicatePrepared().execute({ duplicateGroupId, songId });
};

export const removeIgnoredDuplicate = async (duplicateGroupId: string, songId: number) => {
  await removeIgnoredDuplicatePrepared().execute({ duplicateGroupId, songId });
};

export const removeIgnoredDuplicatesForGroup = async (duplicateGroupId: string) => {
  await removeIgnoredDuplicatesForGroupPrepared().execute({ duplicateGroupId });
};

export const isAllIgnoredDuplicates = async (duplicateGroupId: string, totalCount: number) => {
  const result = await getIgnoredDuplicatesForGroupPrepared().execute({ duplicateGroupId });

  return result.length === totalCount;
};
