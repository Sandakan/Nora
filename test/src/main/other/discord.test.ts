import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setActivityMock = vi.fn();
const clearActivityMock = vi.fn();
const loginMock = vi.fn();
const getUserSettingsMock = vi.fn();
const loggerMock = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn()
};

type EventHandler = (...args: unknown[]) => unknown;

let mockClientInstance: {
  isConnected: boolean;
  user: {
    setActivity: typeof setActivityMock;
    clearActivity: typeof clearActivityMock;
  } | null;
  login: typeof loginMock;
  on: (event: string, handler: EventHandler) => void;
  emit: (event: string, ...args: unknown[]) => Promise<void>;
};

vi.mock('@xhayper/discord-rpc', () => {
  function MockClient() {
    const handlers = new Map<string, EventHandler[]>();
    const client = {
      isConnected: false,
      user: null as {
        setActivity: typeof setActivityMock;
        clearActivity: typeof clearActivityMock;
      } | null,
      login: loginMock,
      on(event: string, handler: EventHandler) {
        const list = handlers.get(event) ?? [];
        list.push(handler);
        handlers.set(event, list);
        return client;
      },
      async emit(event: string, ...args: unknown[]) {
        const list = handlers.get(event) ?? [];
        for (const handler of list) {
          await handler(...args);
        }
      }
    };
    mockClientInstance = client;
    return client;
  }

  return { Client: MockClient };
});

vi.mock('@main/db/queries/settings', () => ({
  getUserSettings: getUserSettingsMock
}));

vi.mock('../../../../src/main/logger', () => ({
  default: loggerMock
}));

describe('discord RPC client wrapper', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.stubEnv('MAIN_VITE_DISCORD_CLIENT_ID', 'test-client-id');

    setActivityMock.mockResolvedValue(undefined);
    clearActivityMock.mockResolvedValue(undefined);
    loginMock.mockResolvedValue(undefined);
    getUserSettingsMock.mockResolvedValue({ enableDiscordRPC: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('skips setActivity and clearActivity when isConnected is false even if user is set', async () => {
    const { Initialize, setDiscordRPC, clearDiscordRPC } =
      await import('../../../../src/main/other/discord');

    Initialize();
    mockClientInstance.user = {
      setActivity: setActivityMock,
      clearActivity: clearActivityMock
    };
    mockClientInstance.isConnected = false;

    setDiscordRPC({ details: 'Song A', state: 'Artist A' });
    clearDiscordRPC();

    expect(setActivityMock).not.toHaveBeenCalled();
    expect(clearActivityMock).not.toHaveBeenCalled();
    expect(loggerMock.error).not.toHaveBeenCalled();
  });

  it('re-applies cached lastActivity when client becomes ready', async () => {
    const { Initialize, setDiscordRPC } = await import('../../../../src/main/other/discord');

    Initialize();
    mockClientInstance.isConnected = false;
    setDiscordRPC({ details: 'Cached Song', state: 'Cached Artist' });

    mockClientInstance.isConnected = true;
    mockClientInstance.user = {
      setActivity: setActivityMock,
      clearActivity: clearActivityMock
    };
    await mockClientInstance.emit('ready');

    expect(setActivityMock).toHaveBeenCalledTimes(1);
    expect(setActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        details: 'Cached Song',
        state: 'Cached Artist',
        instance: true,
        type: 2
      })
    );
  });

  it('logs NOT_CONNECTED and CONNECTION_ENDED races at debug level instead of error', async () => {
    const { Initialize, setDiscordRPC, clearDiscordRPC } =
      await import('../../../../src/main/other/discord');

    Initialize();
    mockClientInstance.isConnected = true;
    mockClientInstance.user = {
      setActivity: setActivityMock,
      clearActivity: clearActivityMock
    };

    const notConnectedError = Object.assign(new Error(''), { name: 'NOT_CONNECTED', code: 4 });
    const connectionEndedError = Object.assign(new Error('Connection ended'), {
      name: 'CONNECTION_ENDED',
      code: 3
    });

    setActivityMock.mockRejectedValueOnce(notConnectedError);
    clearActivityMock.mockRejectedValueOnce(connectionEndedError);

    setDiscordRPC({ details: 'Song B', state: 'Artist B' });
    clearDiscordRPC();
    await Promise.resolve();

    expect(loggerMock.error).not.toHaveBeenCalled();
    expect(loggerMock.debug).toHaveBeenCalledWith(
      'Failed to set Discord activity (Discord not connected)',
      { error: notConnectedError }
    );
    expect(loggerMock.debug).toHaveBeenCalledWith(
      'Failed to clear Discord activity (Discord not connected)',
      { error: connectionEndedError }
    );
  });

  it('logs unexpected setActivity errors at error level', async () => {
    const { Initialize, setDiscordRPC } = await import('../../../../src/main/other/discord');

    Initialize();
    mockClientInstance.isConnected = true;
    mockClientInstance.user = {
      setActivity: setActivityMock,
      clearActivity: clearActivityMock
    };

    const unexpectedError = new Error('Payload invalid');
    setActivityMock.mockRejectedValueOnce(unexpectedError);

    setDiscordRPC({ details: 'Song C', state: 'Artist C' });
    await Promise.resolve();

    expect(loggerMock.error).toHaveBeenCalledWith('Failed to set Discord activity', {
      error: unexpectedError
    });
  });

  it('deduplicates reconnect timers across repeated disconnected events and login failures', async () => {
    loginMock.mockRejectedValue(new Error('IPC pipe unavailable'));

    const { Initialize } = await import('../../../../src/main/other/discord');

    Initialize();
    expect(loginMock).toHaveBeenCalledTimes(1);

    await Promise.resolve();
    await mockClientInstance.emit('disconnected');
    await mockClientInstance.emit('disconnected');

    await vi.advanceTimersByTimeAsync(5000);
    expect(loginMock).toHaveBeenCalledTimes(2);
  });
});
