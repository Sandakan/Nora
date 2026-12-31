import os from 'os';

import { afterEach, describe, expect, it, vi } from 'vitest';

const mockApp = vi.hoisted(() => ({
  isPackaged: true,
  getVersion: vi.fn(() => '4.0.0-alpha.10')
}));

vi.mock('electron', () => ({
  app: mockApp
}));

import { getAppInfo } from '@main/utils/getAppInfo';

describe('getAppInfo', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    mockApp.isPackaged = true;
    vi.restoreAllMocks();
  });

  it('returns PRODUCTION environment and formatted systemInfo when packaged', () => {
    process.env.NODE_ENV = 'production';
    mockApp.isPackaged = true;

    const info = getAppInfo();

    expect(info.environment).toBe('PRODUCTION');
    expect(info.appVersion).toBe('v4.0.0-alpha.10');
    expect(info.systemInfo.platform).toBe(os.platform());
    expect(info.systemInfo.architechture).toBe(os.arch());
    expect(info.systemInfo.totalMemory).toMatch(/^\d+ \([\d.]+ GB\)$/);
  });

  it('returns DEV environment when unpackaged or NODE_ENV is development', () => {
    mockApp.isPackaged = false;
    expect(getAppInfo().environment).toBe('DEV');

    mockApp.isPackaged = true;
    process.env.NODE_ENV = 'development';
    expect(getAppInfo().environment).toBe('DEV');
  });

  it('falls back safely when os.cpus returns an empty array', () => {
    vi.spyOn(os, 'cpus').mockReturnValue([]);

    expect(getAppInfo().systemInfo.cpu).toBe('Unknown CPU');
  });
});
