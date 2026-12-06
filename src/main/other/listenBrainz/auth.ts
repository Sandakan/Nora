import { saveUserSettings } from '@main/db/queries/settings';
import logger from '@main/logger';
import { dataUpdateEvent, sendMessageToRenderer } from '@main/main';
import { encrypt, isEncryptionAvailable } from '@main/utils/safeStorage';

import type { ValidateTokenResponse } from '../../../types/listenbrainz_api';
import { listenBrainzFetch, normalizeServerUrl } from './client';
import { DEFAULT_LISTENBRAINZ_SERVER_URL } from './constants';

export {
  getListenBrainzAuthData,
  getListenBrainzSessionStatus,
  type ListenBrainzAuthData
} from './authData';

export async function connectListenBrainz(
  rawToken: string,
  rawServerUrl?: string | null
): Promise<{ success: boolean; username?: string; error?: string }> {
  const token = rawToken.trim();
  if (!token) {
    return { success: false, error: 'User token is required.' };
  }

  const serverUrl = normalizeServerUrl(rawServerUrl);

  try {
    const encryptionAvailable = await isEncryptionAvailable();
    if (!encryptionAvailable) {
      logger.error('OS credential encryption is unavailable on this system.');
      sendMessageToRenderer({ messageCode: 'ENCRYPTION_UNAVAILABLE' });
      return { success: false, error: 'OS credential encryption is unavailable on this system.' };
    }

    const res = await listenBrainzFetch<ValidateTokenResponse>('/1/validate-token', {
      baseUrl: serverUrl,
      token,
      method: 'GET'
    });

    if (!res.valid) {
      logger.warn('ListenBrainz token validation failed.', { serverUrl });
      sendMessageToRenderer({ messageCode: 'LISTENBRAINZ_LOGIN_FAILED' });
      return { success: false, error: res.message || 'Invalid ListenBrainz user token.' };
    }

    const username = res.user_name?.trim() || 'ListenBrainz User';
    const encryptedToken = await encrypt(token);

    await saveUserSettings({
      listenBrainzUsername: username,
      listenBrainzToken: encryptedToken,
      listenBrainzServerUrl: serverUrl === DEFAULT_LISTENBRAINZ_SERVER_URL ? null : serverUrl,
      sendSongScrobblingDataToListenBrainz: true,
      sendNowPlayingSongDataToListenBrainz: true,
      sendSongFavoritesDataToListenBrainz: true
    } as UserSettingsUpdate & { listenBrainzToken: string });

    dataUpdateEvent('userData');
    sendMessageToRenderer({ messageCode: 'LISTENBRAINZ_LOGIN_SUCCESS' });
    logger.info('Connected ListenBrainz account.', { username, serverUrl });

    return { success: true, username };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to validate token.';
    logger.error('Error connecting ListenBrainz account.', { error, serverUrl });
    sendMessageToRenderer({ messageCode: 'LISTENBRAINZ_LOGIN_FAILED' });
    return { success: false, error: message };
  }
}

export async function disconnectListenBrainz(): Promise<void> {
  await saveUserSettings({
    listenBrainzUsername: null,
    listenBrainzToken: null,
    sendSongScrobblingDataToListenBrainz: false,
    sendNowPlayingSongDataToListenBrainz: false,
    sendSongFavoritesDataToListenBrainz: false
  } as UserSettingsUpdate & { listenBrainzToken: string | null });

  dataUpdateEvent('userData');
  sendMessageToRenderer({ messageCode: 'LISTENBRAINZ_DISCONNECTED' });
  logger.info('Disconnected ListenBrainz account.');
}
