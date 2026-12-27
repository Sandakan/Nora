import { getUserSettings } from '@main/db/queries/settings';

import logger from '../logger';
import { Initialize, clearDiscordRPC, setDiscordRPC } from './discord';

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let latestData: DiscordActivity | null = null;
let activityGeneration = 0;

export const setDiscordRpcActivity = async (data: DiscordActivity) => {
  const generation = activityGeneration;
  try {
    const userSettings = await getUserSettings();
    if (generation !== activityGeneration) return;

    const { enableDiscordRPC } = userSettings ?? {};

    if (!enableDiscordRPC)
      return logger.debug('Discord Rich Presence skipped.', {
        reason: { enableDiscordRPC }
      });
    Initialize();

    if (debounceTimer) {
      latestData = data;
      return;
    }

    setDiscordRPC(data);

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      const pending = latestData;
      latestData = null;
      if (pending) {
        logger.debug('Send last activity in the queue.');
        setDiscordRPC(pending);
      }
      logger.debug('Clear activity queue.');
    }, 1000);
  } catch (error) {
    logger.error('Failed to set discord rich presence activity.', { error });
  }
};

export const clearDiscordRpcActivity = async (clearCompletely = false) => {
  activityGeneration += 1;
  const generation = activityGeneration;

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  latestData = null;

  if (clearCompletely) {
    clearDiscordRPC();
    return;
  }

  try {
    const userSettings = await getUserSettings();
    if (generation !== activityGeneration) return;

    if (!userSettings?.enableDiscordRPC) {
      clearDiscordRPC();
      return;
    }

    setDiscordRPC(null);
  } catch (error) {
    logger.error('Failed to clear discord rich presence activity.', { error });
    clearDiscordRPC();
  }
};
