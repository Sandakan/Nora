import { describe, expect, it, vi } from 'vitest';

vi.mock('@renderer/i18n', () => ({
  default: {
    t: (key: string) => key
  }
}));

import { normalizedKeys } from '@renderer/other/appShortcuts';
import { resolveShortcuts } from '@renderer/other/keyboardShortcutsDefaults';

describe('resolveShortcuts', () => {
  it('resolves all default shortcuts with stable action IDs', () => {
    const categories = resolveShortcuts();
    const all = categories.flatMap((c) => c.shortcuts);

    expect(categories.length).toBeGreaterThan(0);
    expect(all.find((s) => s.id === 'playPause')?.keys).toEqual([normalizedKeys.spaceKey]);
    expect(all.find((s) => s.id === 'goToSearch')?.keys).toEqual([normalizedKeys.ctrlKey, 'F']);
  });

  it('applies user overrides by action ID while preserving all other defaults', () => {
    const categories = resolveShortcuts({
      playPause: ['K'],
      goToSearch: ['Ctrl', 'K']
    });
    const all = categories.flatMap((c) => c.shortcuts);

    expect(all.find((s) => s.id === 'playPause')?.keys).toEqual(['K']);
    expect(all.find((s) => s.id === 'goToSearch')?.keys).toEqual(['Ctrl', 'K']);
    expect(all.find((s) => s.id === 'toggleMute')?.keys).toEqual([normalizedKeys.ctrlKey, 'M']);
  });
});
