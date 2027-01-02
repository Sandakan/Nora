import { DEFAULT_UI_PREFERENCES } from '@common/userSettingsDefaults';
import { describe, expect, it } from 'vitest';

describe('DEFAULT_UI_PREFERENCES', () => {
  it('enables auto-hiding player title bars by default', () => {
    expect(DEFAULT_UI_PREFERENCES.autoHidePlayerTitleBar).toBe(true);
  });

  it('enables true OS fullscreen mode for the Full Screen Player by default', () => {
    expect(DEFAULT_UI_PREFERENCES.useTrueFullScreenInFullScreenPlayer).toBe(true);
  });
});
