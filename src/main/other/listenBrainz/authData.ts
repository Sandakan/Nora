import { getUserSettings } from '@main/db/queries/settings';
import logger from '@main/logger';
import { decrypt } from '@main/utils/safeStorage';

import { isOfficialListenBrainzServer, normalizeServerUrl } from './client';
import { DEFAULT_LISTENBRAINZ_SERVER_URL } from './constants';

export interface ListenBrainzAuthData {
  token: string;
  username: string;
  serverUrl: string;
  isOfficialServer: boolean;
}

export async function getListenBrainzAuthData(): Promise<ListenBrainzAuthData | null> {
  try {
    const settings = await getUserSettings();
    const encryptedToken = settings.listenBrainzToken;
    const username = settings.listenBrainzUsername;

    if (!encryptedToken || !username) return null;

    const token = await decrypt(encryptedToken);
    if (!token) return null;

    const serverUrl = normalizeServerUrl(settings.listenBrainzServerUrl);
    return {
      token,
      username,
      serverUrl,
      isOfficialServer: isOfficialListenBrainzServer(serverUrl)
    };
  } catch (error) {
    logger.debug('Failed to retrieve ListenBrainz auth data.', { error });
    return null;
  }
}

export async function getListenBrainzSessionStatus(): Promise<ListenBrainzSessionStatus> {
  try {
    const settings = await getUserSettings();
    const serverUrl = normalizeServerUrl(settings.listenBrainzServerUrl);
    const isOfficialServer = isOfficialListenBrainzServer(serverUrl);
    const isConnected = Boolean(settings.listenBrainzToken && settings.listenBrainzUsername);

    return {
      isConnected,
      username: settings.listenBrainzUsername ?? undefined,
      serverUrl,
      isOfficialServer
    };
  } catch {
    return {
      isConnected: false,
      serverUrl: DEFAULT_LISTENBRAINZ_SERVER_URL,
      isOfficialServer: true
    };
  }
}
