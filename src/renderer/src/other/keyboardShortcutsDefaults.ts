import i18n from '@renderer/i18n';
import { normalizedKeys } from '@renderer/other/appShortcuts';
import type { ParseKeys } from 'i18next';

interface ShortcutDefinition {
  id: ShortcutActionId;
  labelKey: ParseKeys;
  defaultKeys: string[];
}

interface ShortcutCategoryDefinition {
  titleKey: ParseKeys;
  shortcuts: ShortcutDefinition[];
}

export const KEYBOARD_SHORTCUT_CATALOG: ShortcutCategoryDefinition[] = [
  {
    titleKey: 'appShortcutsPrompt.mediaPlayback',
    shortcuts: [
      {
        id: 'playPause',
        labelKey: 'appShortcutsPrompt.playPause',
        defaultKeys: [normalizedKeys.spaceKey]
      },
      {
        id: 'toggleMute',
        labelKey: 'appShortcutsPrompt.toggleMute',
        defaultKeys: [normalizedKeys.ctrlKey, 'M']
      },
      {
        id: 'nextSong',
        labelKey: 'appShortcutsPrompt.nextSong',
        defaultKeys: [normalizedKeys.ctrlKey, normalizedKeys.rightArrowKey]
      },
      {
        id: 'prevSong',
        labelKey: 'appShortcutsPrompt.prevSong',
        defaultKeys: [normalizedKeys.ctrlKey, normalizedKeys.leftArrowKey]
      },
      {
        id: 'tenSecondsForward',
        labelKey: 'appShortcutsPrompt.tenSecondsForward',
        defaultKeys: [normalizedKeys.shiftKey, normalizedKeys.rightArrowKey]
      },
      {
        id: 'tenSecondsBackward',
        labelKey: 'appShortcutsPrompt.tenSecondsBackward',
        defaultKeys: [normalizedKeys.shiftKey, normalizedKeys.leftArrowKey]
      },
      {
        id: 'upVolume',
        labelKey: 'appShortcutsPrompt.upVolume',
        defaultKeys: [normalizedKeys.ctrlKey, normalizedKeys.upArrowKey]
      },
      {
        id: 'downVolume',
        labelKey: 'appShortcutsPrompt.downVolume',
        defaultKeys: [normalizedKeys.ctrlKey, normalizedKeys.downArrowKey]
      },
      {
        id: 'toggleShuffle',
        labelKey: 'appShortcutsPrompt.toggleShuffle',
        defaultKeys: [normalizedKeys.ctrlKey, 'S']
      },
      {
        id: 'toggleRepeat',
        labelKey: 'appShortcutsPrompt.toggleRepeat',
        defaultKeys: [normalizedKeys.ctrlKey, 'T']
      },
      {
        id: 'toggleFavorite',
        labelKey: 'appShortcutsPrompt.toggleFavorite',
        defaultKeys: [normalizedKeys.ctrlKey, 'H']
      },
      {
        id: 'toggleDislike',
        labelKey: 'appShortcutsPrompt.toggleDislike',
        defaultKeys: [normalizedKeys.ctrlKey, 'D']
      },
      {
        id: 'upPlaybackRate',
        labelKey: 'appShortcutsPrompt.upPlaybackRate',
        defaultKeys: [normalizedKeys.ctrlKey, ']']
      },
      {
        id: 'downPlaybackRate',
        labelKey: 'appShortcutsPrompt.downPlaybackRate',
        defaultKeys: [normalizedKeys.ctrlKey, '[']
      },
      {
        id: 'resetPlaybackRate',
        labelKey: 'appShortcutsPrompt.resetPlaybackRate',
        defaultKeys: [normalizedKeys.ctrlKey, '\\']
      },
      {
        id: 'openAppShortcutsPrompt',
        labelKey: 'appShortcutsPrompt.openAppShortcutsPrompt',
        defaultKeys: [normalizedKeys.ctrlKey, '/']
      }
    ]
  },
  {
    titleKey: 'appShortcutsPrompt.navigation',
    shortcuts: [
      {
        id: 'goHome',
        labelKey: 'appShortcutsPrompt.goHome',
        defaultKeys: [normalizedKeys.altKey, normalizedKeys.homeKey]
      },
      {
        id: 'goBack',
        labelKey: 'appShortcutsPrompt.goBack',
        defaultKeys: [normalizedKeys.altKey, normalizedKeys.leftArrowKey]
      },
      {
        id: 'goForward',
        labelKey: 'appShortcutsPrompt.goForward',
        defaultKeys: [normalizedKeys.altKey, normalizedKeys.rightArrowKey]
      },
      {
        id: 'openMiniPlayer',
        labelKey: 'appShortcutsPrompt.openMiniPlayer',
        defaultKeys: [normalizedKeys.ctrlKey, 'N']
      },
      {
        id: 'goToLyrics',
        labelKey: 'appShortcutsPrompt.goToLyrics',
        defaultKeys: [normalizedKeys.ctrlKey, 'L']
      },
      {
        id: 'goToQueue',
        labelKey: 'appShortcutsPrompt.goToQueue',
        defaultKeys: [normalizedKeys.ctrlKey, 'Q']
      },
      {
        id: 'goToSearch',
        labelKey: 'appShortcutsPrompt.goToSearch',
        defaultKeys: [normalizedKeys.ctrlKey, 'F']
      }
    ]
  },
  {
    titleKey: 'appShortcutsPrompt.selections',
    shortcuts: [
      {
        id: 'selectMultipleItems',
        labelKey: 'appShortcutsPrompt.selectMultipleItems',
        defaultKeys: [normalizedKeys.shiftKey, normalizedKeys.mouseClick]
      }
    ]
  },
  {
    titleKey: 'appShortcutsPrompt.lyrics',
    shortcuts: [
      {
        id: 'playNextLyricsLine',
        labelKey: 'appShortcutsPrompt.playNextLyricsLine',
        defaultKeys: [normalizedKeys.altKey, normalizedKeys.downArrowKey]
      },
      {
        id: 'playPrevLyricsLine',
        labelKey: 'appShortcutsPrompt.playPrevLyricsLine',
        defaultKeys: [normalizedKeys.altKey, normalizedKeys.upArrowKey]
      }
    ]
  },
  {
    titleKey: 'appShortcutsPrompt.lyricsEditor',
    shortcuts: [
      {
        id: 'selectNextLyricsLine',
        labelKey: 'appShortcutsPrompt.selectNextLyricsLine',
        defaultKeys: [normalizedKeys.enterKey]
      },
      {
        id: 'selectPrevLyricsLine',
        labelKey: 'appShortcutsPrompt.selectPrevLyricsLine',
        defaultKeys: [normalizedKeys.shiftKey, normalizedKeys.enterKey]
      },
      {
        id: 'selectCustomLyricsLine',
        labelKey: 'appShortcutsPrompt.selectCustomLyricsLine',
        defaultKeys: [normalizedKeys.doubleClick]
      }
    ]
  },
  {
    titleKey: 'appShortcutsPrompt.otherShortcuts',
    shortcuts: [
      {
        id: 'toggleTheme',
        labelKey: 'appShortcutsPrompt.toggleTheme',
        defaultKeys: [normalizedKeys.ctrlKey, 'Y']
      },
      {
        id: 'toggleMiniPlayerAlwaysOnTop',
        labelKey: 'appShortcutsPrompt.toggleMiniPlayerAlwaysOnTop',
        defaultKeys: [normalizedKeys.ctrlKey, 'O']
      },
      {
        id: 'reload',
        labelKey: 'appShortcutsPrompt.reload',
        defaultKeys: [normalizedKeys.ctrlKey, 'R']
      },
      {
        id: 'openDevtools',
        labelKey: 'appShortcutsPrompt.openDevtools',
        defaultKeys: ['F12']
      }
    ]
  }
];

export const resolveShortcuts = (overrides: ShortcutOverrides = {}): ShortcutCategoryList =>
  KEYBOARD_SHORTCUT_CATALOG.map((category) => ({
    shortcutCategoryTitle: i18n.t(category.titleKey),
    shortcuts: category.shortcuts.map((shortcut) => ({
      id: shortcut.id,
      label: i18n.t(shortcut.labelKey),
      keys: overrides[shortcut.id] ?? shortcut.defaultKeys
    }))
  }));
