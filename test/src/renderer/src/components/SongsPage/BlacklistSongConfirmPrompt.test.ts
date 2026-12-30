import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  stateSlots,
  mockSetPreference,
  mockAddNewNotifications,
  mockChangePromptMenuData,
  mockBlacklistSongs
} = vi.hoisted(() => ({
  stateSlots: [] as unknown[],
  mockSetPreference: vi.fn(),
  mockAddNewNotifications: vi.fn(),
  mockChangePromptMenuData: vi.fn(),
  mockBlacklistSongs: vi.fn()
}));

let stateIdx = 0;

function resetState() {
  stateSlots.length = 0;
  stateIdx = 0;
}

function beginRender() {
  stateIdx = 0;
}

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useContext: () => ({
      addNewNotifications: mockAddNewNotifications,
      changePromptMenuData: mockChangePromptMenuData
    }),
    useState: <T>(initial: T) => {
      const idx = stateIdx++;
      if (!(idx in stateSlots)) {
        stateSlots[idx] = initial;
      }
      const setState = (next: T | ((prev: T) => T)) => {
        stateSlots[idx] =
          typeof next === 'function' ? (next as (prev: T) => T)(stateSlots[idx] as T) : next;
      };
      return [stateSlots[idx] as T, setState] as const;
    }
  };
});

vi.mock('react-i18next', () => ({
  Trans: () => null,
  useTranslation: () => ({
    t: (key: string) => key
  })
}));

vi.mock('@renderer/hooks/useSettings', () => ({
  useUiPreferences: () => ({
    preferences: {},
    setPreference: mockSetPreference
  })
}));

vi.mock('@renderer/contexts/AppUpdateContext', () => ({
  AppUpdateContext: {}
}));

vi.mock('@renderer/components/Button', () => ({
  default: () => null
}));

vi.mock('@renderer/components/Checkbox', () => ({
  default: () => null
}));

import BlacklistSongConfirmPrompt from '@renderer/components/SongsPage/BlacklistSongConfirmPrompt';

interface ElementLike {
  props?: Record<string, unknown>;
}

function findElementByProp(
  node: unknown,
  predicate: (props: Record<string, unknown>) => boolean
): ElementLike | undefined {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findElementByProp(item, predicate);
      if (found) return found;
    }
    return undefined;
  }

  const el = node as ElementLike;
  if (el.props && predicate(el.props)) return el;
  if (el.props?.children) return findElementByProp(el.props.children, predicate);
  return undefined;
}

describe('BlacklistSongConfirmPrompt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetState();
    mockBlacklistSongs.mockResolvedValue(undefined);
    (globalThis as unknown as { window: unknown }).window = {
      api: {
        audioLibraryControls: {
          blacklistSongs: mockBlacklistSongs
        }
      }
    };
  });

  it('persists doNotShowBlacklistSongConfirm when checkbox is checked and blacklist succeeds', async () => {
    beginRender();
    let tree = BlacklistSongConfirmPrompt({ songIds: [1], title: 'Track 1' });

    const checkbox = findElementByProp(tree, (p) => p.id === 'doNotShowAgainCheckbox');
    const onCheckedChange = checkbox?.props?.checkedStateUpdateFunction as
      | ((state: boolean) => void)
      | undefined;
    expect(onCheckedChange).toBeDefined();
    onCheckedChange?.(true);

    beginRender();
    tree = BlacklistSongConfirmPrompt({ songIds: [1], title: 'Track 1' });

    const button = findElementByProp(tree, (p) => typeof p.clickHandler === 'function');
    const clickHandler = button?.props?.clickHandler as (() => Promise<void>) | undefined;
    expect(clickHandler).toBeDefined();
    await clickHandler?.();

    expect(mockBlacklistSongs).toHaveBeenCalledWith([1]);
    expect(mockSetPreference).toHaveBeenCalledWith('doNotShowBlacklistSongConfirm', true);
    expect(mockSetPreference).not.toHaveBeenCalledWith('isSongIndexingEnabled', expect.anything());
    expect(mockChangePromptMenuData).toHaveBeenCalledWith(false);
    expect(mockAddNewNotifications).toHaveBeenCalledTimes(1);
  });

  it('does not persist preference when checkbox is unchecked', async () => {
    beginRender();
    const tree = BlacklistSongConfirmPrompt({ songIds: [2], title: 'Track 2' });

    const button = findElementByProp(tree, (p) => typeof p.clickHandler === 'function');
    const clickHandler = button?.props?.clickHandler as (() => Promise<void>) | undefined;
    expect(clickHandler).toBeDefined();
    await clickHandler?.();

    expect(mockBlacklistSongs).toHaveBeenCalledWith([2]);
    expect(mockSetPreference).not.toHaveBeenCalled();
    expect(mockChangePromptMenuData).toHaveBeenCalledWith(false);
  });

  it('does not persist preference or close prompt when blacklistSongs rejects', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBlacklistSongs.mockRejectedValueOnce(new Error('DB failure'));

    beginRender();
    let tree = BlacklistSongConfirmPrompt({ songIds: [3], title: 'Track 3' });

    const checkbox = findElementByProp(tree, (p) => p.id === 'doNotShowAgainCheckbox');
    const onCheckedChange = checkbox?.props?.checkedStateUpdateFunction as
      | ((state: boolean) => void)
      | undefined;
    expect(onCheckedChange).toBeDefined();
    onCheckedChange?.(true);

    beginRender();
    tree = BlacklistSongConfirmPrompt({ songIds: [3], title: 'Track 3' });

    const button = findElementByProp(tree, (p) => typeof p.clickHandler === 'function');
    const clickHandler = button?.props?.clickHandler as (() => Promise<void>) | undefined;
    expect(clickHandler).toBeDefined();
    await clickHandler?.();

    expect(mockSetPreference).not.toHaveBeenCalled();
    expect(mockChangePromptMenuData).not.toHaveBeenCalled();
    expect(mockAddNewNotifications).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});
