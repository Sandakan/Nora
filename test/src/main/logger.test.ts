import { beforeEach, describe, expect, test, vi } from 'vitest';

const { mockError, mockDebug } = vi.hoisted(() => ({
  mockError: vi.fn(),
  mockDebug: vi.fn()
}));

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getPath: () => '/tmp/nora-test'
  }
}));

vi.mock('winston', () => ({
  default: {
    transports: {
      Console: vi.fn(),
      File: vi.fn()
    },
    format: {
      combine: vi.fn(),
      timestamp: vi.fn(),
      json: vi.fn(),
      colorize: vi.fn(),
      simple: vi.fn()
    },
    createLogger: () => ({
      info: vi.fn(),
      error: mockError,
      warn: vi.fn(),
      debug: mockDebug,
      silly: vi.fn(),
      verbose: vi.fn()
    })
  }
}));

import logger, { serializeLogValue } from '../../../src/main/logger';

describe('logger Error serialization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('serializes Error name, message, stack, code, and nested cause inside data', () => {
    const rootCause = new Error('ENOENT: file not found') as Error & { code?: string };
    rootCause.code = 'ENOENT';
    const err = new Error('Failed to parse song', { cause: rootCause });

    logger.error('Error occurred when parsing a song.', {
      error: err,
      absoluteFilePath: 'D:\\Music\\song.mp3'
    });

    expect(mockError).toHaveBeenCalledTimes(1);
    const loggedMeta = mockError.mock.calls[0][1] as {
      data: { error: Record<string, unknown>; absoluteFilePath: string };
    };
    expect(loggedMeta.data.absoluteFilePath).toBe('D:\\Music\\song.mp3');
    expect(loggedMeta.data.error.name).toBe('Error');
    expect(loggedMeta.data.error.message).toBe('Failed to parse song');
    expect(typeof loggedMeta.data.error.stack).toBe('string');
    expect(loggedMeta.data.error.cause).toMatchObject({
      name: 'Error',
      message: 'ENOENT: file not found',
      code: 'ENOENT'
    });
  });

  test('serializes Error instances in logger.debug and handles circular references', () => {
    const err = new Error('read error');
    const payload: Record<string, unknown> = { error: err };
    payload.self = payload;

    logger.debug('Retrying...', payload);

    expect(mockDebug).toHaveBeenCalledTimes(1);
    const loggedMeta = mockDebug.mock.calls[0][1] as {
      data: { error: Record<string, unknown>; self: string };
    };
    expect(loggedMeta.data.error.message).toBe('read error');
    expect(loggedMeta.data.self).toBe('[Circular]');

    expect(serializeLogValue(null)).toBeNull();
  });

  test('uses .dev.log.txt when app is not packaged and .prod.log.txt when packaged in production', async () => {
    const { logFilePath } = await import('../../../src/main/logger');
    expect(logFilePath).toMatch(/\.dev\.log\.txt$/);

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    vi.resetModules();

    vi.doMock('electron', () => ({
      app: {
        isPackaged: true,
        getPath: () => '/tmp/nora-test'
      }
    }));

    try {
      const prodLogger = await import('../../../src/main/logger');
      expect(prodLogger.logFilePath).toMatch(/\.prod\.log\.txt$/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      vi.resetModules();
    }
  });

  test('enables debug file transport in production when --debug-logs flag is passed', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevArgv = process.argv;
    process.env.NODE_ENV = 'production';
    process.argv = [...prevArgv, '--debug-logs'];
    vi.resetModules();

    const mockFileTransport = vi.fn();
    vi.doMock('electron', () => ({
      app: {
        isPackaged: true,
        getPath: () => '/tmp/nora-test'
      }
    }));
    vi.doMock('winston', () => ({
      default: {
        transports: {
          Console: vi.fn(),
          File: mockFileTransport
        },
        format: {
          combine: vi.fn(),
          timestamp: vi.fn(),
          json: vi.fn(),
          colorize: vi.fn(),
          simple: vi.fn()
        },
        createLogger: () => ({
          info: vi.fn(),
          error: mockError,
          warn: vi.fn(),
          debug: mockDebug,
          silly: vi.fn(),
          verbose: vi.fn()
        })
      }
    }));

    try {
      const prodLogger = await import('../../../src/main/logger');
      expect(prodLogger.IS_DEBUG_LOGS_ENABLED).toBe(true);
      expect(prodLogger.logFilePath).toMatch(/\.prod\.log\.txt$/);
      expect(mockFileTransport).toHaveBeenCalledWith(expect.objectContaining({ level: 'debug' }));
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.argv = prevArgv;
      vi.resetModules();
    }
  });
});
