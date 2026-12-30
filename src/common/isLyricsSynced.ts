export const LYRIC_LANG_TAG_PATTERN = '[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*';

// matches unsynced, synced, or an enhanced synced lyrics line
export const LYRICS_LINE_REGEX = new RegExp(
  `^(?<timestamp>\\[\\d+:\\d{1,2}\\.\\d{1,3}])?(\\[(?:lang:)?(?<lang>${LYRIC_LANG_TAG_PATTERN})])?(?=(?<lyric>.+$))`,
  'gm'
);

export const SYNCED_LYRICS_REGEX = new RegExp(
  `^(\\[(?:lang:)?(?<lang>${LYRIC_LANG_TAG_PATTERN})])?(?<timestamp>\\[(?<sec>\\d+):(?<ms>\\d{1,2}\\.\\d{1,3})])(\\[(?:lang:)?(?:${LYRIC_LANG_TAG_PATTERN})])?(?=(?<lyric>.+$))`,
  'gm'
);
export const EXTENDED_SYNCED_LYRICS_LINE_REGEX =
  /(?<extSyncTimeStamp>[[<]\d+:\d{1,2}\.\d{1,3}[\]>]) ?(?=(?<lyric>[^<>\n]+))/gm;
export const EXTENDED_SYNCED_LYRICS_REGEX =
  /(?<extSyncTimeStamp><\d+:\d{1,2}\.\d{1,3}>) ?(?=(?<lyric>[^<>\n]+))/gm;

const isLyricsSynced = (lyrics: string) => {
  const bool = SYNCED_LYRICS_REGEX.test(lyrics);
  SYNCED_LYRICS_REGEX.lastIndex = 0;

  return bool;
};

export const isLyricsEnhancedSynced = (syncedLyricsString: string) => {
  const isEnhancedSynced = EXTENDED_SYNCED_LYRICS_REGEX.test(syncedLyricsString);
  EXTENDED_SYNCED_LYRICS_REGEX.lastIndex = 0;

  return isEnhancedSynced;
};

export const isAnExtendedSyncedLyricsLine = (line: string) => {
  const bool = EXTENDED_SYNCED_LYRICS_LINE_REGEX.test(line);
  EXTENDED_SYNCED_LYRICS_LINE_REGEX.lastIndex = 0;

  return bool;
};

export default isLyricsSynced;
