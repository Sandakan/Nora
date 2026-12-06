import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getUserSettings, saveUserSettings } from '../../../../../src/main/db/queries/settings';
import { dataUpdateEvent, sendMessageToRenderer } from '../../../../../src/main/main';
import {
  connectListenBrainz,
  disconnectListenBrainz,
  getListenBrainzAuthData,
  getListenBrainzSessionStatus
} from '../../../../../src/main/other/listenBrainz/auth';
import { listenBrainzFetch } from '../../../../../src/main/other/listenBrainz/client';
import {
  decrypt,
  encrypt,
  isEncryptionAvailable
} from '../../../../../src/main/utils/safeStorage';

vi.mock('../../../../../src/main/logger', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));
vi.mock('../../../../../src/main/db/queries/settings', () => ({
  getUserSettings: vi.fn(),
  saveUserSettings: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../../src/main/main', () => ({
  dataUpdateEvent: vi.fn(),
  sendMessageToRenderer: vi.fn()
}));
vi.mock('../../../../../src/main/utils/safeStorage', () => ({
  isEncryptionAvailable: vi.fn().mockResolvedValue(true),
  encrypt: vi.fn().mockResolvedValue('encrypted-token'),
  decrypt: vi.fn().mockResolvedValue('raw-token')
}));
vi.mock('../../../../../src/main/other/listenBrainz/client', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../../../../src/main/other/listenBrainz/client')
  >();
  return {
    ...actual,
    listenBrainzFetch: vi.fn()
  };
});

describe('ListenBrainz auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isEncryptionAvailable).mockResolvedValue(true);
    vi.mocked(encrypt).mockResolvedValue('encrypted-token');
    vi.mocked(decrypt).mockResolvedValue('raw-token');
  });

  it('validates token, encrypts via safeStorage, and saves settings on connect', async () => {
    vi.mocked(listenBrainzFetch).mockResolvedValue({
      code: 200,
      message: 'Token valid.',
      valid: true,
      user_name: 'sandakan'
    });

    const result = await connectListenBrainz('my-token');

    expect(result).toEqual({ success: true, username: 'sandakan' });
    expect(encrypt).toHaveBeenCalledWith('my-token');
    expect(saveUserSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        listenBrainzUsername: 'sandakan',
        listenBrainzToken: 'encrypted-token',
        listenBrainzServerUrl: null,
        sendSongScrobblingDataToListenBrainz: true
      })
    );
    expect(dataUpdateEvent).toHaveBeenCalledWith('userData');
    expect(sendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'LISTENBRAINZ_LOGIN_SUCCESS'
    });
  });

  it('fails gracefully when encryption is unavailable', async () => {
    vi.mocked(isEncryptionAvailable).mockResolvedValue(false);

    const result = await connectListenBrainz('my-token');

    expect(result.success).toBe(false);
    expect(sendMessageToRenderer).toHaveBeenCalledWith({ messageCode: 'ENCRYPTION_UNAVAILABLE' });
    expect(saveUserSettings).not.toHaveBeenCalled();
  });

  it('clears credentials and disables toggles on disconnect', async () => {
    await disconnectListenBrainz();

    expect(saveUserSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        listenBrainzUsername: null,
        listenBrainzToken: null,
        sendSongScrobblingDataToListenBrainz: false,
        sendNowPlayingSongDataToListenBrainz: false,
        sendSongFavoritesDataToListenBrainz: false
      })
    );
    expect(sendMessageToRenderer).toHaveBeenCalledWith({
      messageCode: 'LISTENBRAINZ_DISCONNECTED'
    });
  });

  it('returns decrypted auth data and safe session status for custom server URLs', async () => {
    vi.mocked(getUserSettings).mockResolvedValue({
      listenBrainzUsername: 'alice',
      listenBrainzToken: 'encrypted-token',
      listenBrainzServerUrl: 'https://maloja.local/apis/listenbrainz'
    } as never);

    const auth = await getListenBrainzAuthData();
    expect(auth).toEqual({
      token: 'raw-token',
      username: 'alice',
      serverUrl: 'https://maloja.local/apis/listenbrainz',
      isOfficialServer: false
    });

    const status = await getListenBrainzSessionStatus();
    expect(status).toEqual({
      isConnected: true,
      username: 'alice',
      serverUrl: 'https://maloja.local/apis/listenbrainz',
      isOfficialServer: false
    });
  });
});
