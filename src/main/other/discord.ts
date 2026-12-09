import { getUserSettings } from '@main/db/queries/settings';
import { Client, type SetActivity } from '@xhayper/discord-rpc';

import logger from '../logger';

// Discord activity type 2 renders as "Listening to Nora".
const LISTENING_ACTIVITY_TYPE = 2;

const defaultActivity: SetActivity = {
  details: 'Nora',
  largeImageKey: 'nora_logo',
  smallImageKey: 'song_artwork',
  instance: true,
  type: LISTENING_ACTIVITY_TYPE
};

let discord: Client | null = null;

let lastActivity: SetActivity | undefined;

/**
 * Initializes the Discord RPC client and begins the login/reconnect lifecycle.
 *
 * Creates an IPC Discord RPC client (if one does not already exist), registers handlers to set the
 * last-known activity when the client becomes ready and to retry login on disconnection, and then
 * starts the initial login attempt.
 */
function Initialize() {
  if (discord) return;

  const DISCORD_CLIENT_ID = import.meta.env.MAIN_VITE_DISCORD_CLIENT_ID;
  if (!DISCORD_CLIENT_ID) throw new Error('Discord Client ID not found.');

  discord = new Client({ clientId: DISCORD_CLIENT_ID, transport: { type: 'ipc' } });
  discord.on('ready', async () => {
    try {
      const userSettings = await getUserSettings();
      if (!userSettings?.enableDiscordRPC) {
        lastActivity = undefined;
        return;
      }

      await discord?.user?.setActivity(lastActivity ?? defaultActivity);
    } catch (error) {
      logger.error('Failed to set initial activity on ready', { error });
    }
  });
  discord.on('disconnected', () => {
    setTimeout(() => loginRPC(), 1000).unref();
  });
  loginRPC();
}

/** Attempts to log the IPC Discord RPC client in and schedules a retry if login fails. */
function loginRPC() {
  discord?.login().catch(() => {
    setTimeout(() => loginRPC(), 5000).unref();
  });
}

/**
 * Updates the cached Discord activity and sends it to the connected RPC client.
 *
 * `data` is applied as a listening activity. If `data` is `null`, the activity is reset to the
 * module's default activity. The activity is stored as `lastActivity` so it can be re-applied on
 * reconnect; failures are logged.
 *
 * @param data - Activity fields to apply to the current presence, or `null` to restore the default
 *   activity
 */
function setDiscordRPC(data: DiscordActivity | null) {
  const activity: SetActivity = data
    ? { ...data, instance: true, type: LISTENING_ACTIVITY_TYPE }
    : { ...defaultActivity };

  lastActivity = activity;

  if (!discord?.user) return;

  logger.debug(JSON.stringify(activity));
  discord.user.setActivity(activity).catch((error: unknown) => {
    logger.error('Failed to set Discord activity', { error });
  });
}

/** Clears the cached Discord activity and removes any active Rich Presence from the client. */
function clearDiscordRPC() {
  lastActivity = undefined;

  if (!discord?.user) return;

  discord.user.clearActivity().catch((error: unknown) => {
    logger.error('Failed to clear Discord activity', { error });
  });
}

export { Initialize, clearDiscordRPC, setDiscordRPC };
