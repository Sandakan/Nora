import React, { Fragment, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppUpdateContext } from '../../contexts/AppUpdateContext';
import { useUserPreferences } from '../../hooks/useUserPreferences';
import { resolveShortcuts } from '../../other/keyboardShortcutsDefaults';
import Button from '../Button';
import SensitiveActionConfirmPrompt from '../SensitiveActionConfirmPrompt';
import ShortcutButton from './ShortcutButton';

const AppShortcutsPrompt = () => {
  const { t } = useTranslation();
  const { keyboardShortcuts: shortcutOverrides, saveKeyboardShortcuts } = useUserPreferences();

  const resolvedShortcuts = useMemo(() => resolveShortcuts(shortcutOverrides), [shortcutOverrides]);

  const [newKeys, setNewKeys] = useState<string[]>([]);
  const [editingShortcutId, setEditingShortcutId] = React.useState<ShortcutActionId | null>(null);
  const { changePromptMenuData, addNewNotifications } = React.useContext(AppUpdateContext);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!editingShortcutId) return;

      e.preventDefault();
      e.stopPropagation();

      const keys: string[] = [];
      if (e.ctrlKey) keys.push('Ctrl');
      if (e.metaKey) keys.push('Cmd');
      if (e.altKey) keys.push('Alt');
      if (e.shiftKey) keys.push('Shift');

      const key = e.key;
      if (!['Control', 'Shift', 'Alt', 'Meta'].includes(key)) {
        keys.push(key === ' ' ? 'Space' : key);
      }

      setNewKeys(keys);
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [editingShortcutId]);

  useEffect(() => {
    if (!editingShortcutId) return;

    const handleClickOutside = (e: MouseEvent) => {
      const shortcutElements = document.querySelectorAll('.shortcut.editing');
      const clickedOutside = Array.from(shortcutElements).every(
        (el) => !el.contains(e.target as Node)
      );

      const allShortcuts = resolvedShortcuts.flatMap((category) => category.shortcuts);
      const duplicate = allShortcuts.some(
        (shortcut) =>
          shortcut.id !== editingShortcutId &&
          JSON.stringify(shortcut.keys) === JSON.stringify(newKeys)
      );

      const editingElement = document.querySelector('.shortcut.editing');

      if (duplicate && newKeys.length > 0) {
        editingElement?.classList.add('bg-font-color-crimson', 'dark:bg-font-color-crimson');
        addNewNotifications([
          {
            id: 'duplicateShortcut',
            content: 'This key combination is already in use'
          }
        ]);
        return;
      } else {
        editingElement?.classList.remove('bg-red-200', 'dark:bg-red-800');
      }

      if (clickedOutside) {
        if (newKeys.length > 0 && !duplicate) {
          saveKeyboardShortcuts({
            ...(shortcutOverrides ?? {}),
            [editingShortcutId]: newKeys
          });
        }
        setEditingShortcutId(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [
    editingShortcutId,
    newKeys,
    resolvedShortcuts,
    shortcutOverrides,
    saveKeyboardShortcuts,
    addNewNotifications
  ]);

  const shortcutCategoryComponents = useMemo(
    () =>
      resolvedShortcuts.map((category, categoryIndex) => (
        <li key={categoryIndex} className="shortcut-category mt-8">
          <div className="shortcut-category-title text-font-color-highlight dark:text-dark-font-color-highlight text-2xl">
            {category.shortcutCategoryTitle}
          </div>
          <div className="shortcuts-container ml-4 flex flex-row flex-wrap justify-between">
            {category.shortcuts.map((shortcut) => {
              const isEditing = editingShortcutId === shortcut.id;

              return (
                <div
                  key={shortcut.id}
                  className={`shortcut mb-4 flex w-[45%] items-center justify-between p-2 ${
                    isEditing
                      ? 'editing bg-dark-background-color-3/75 dark:bg-dark-background-color-3/15 rounded-md'
                      : ''
                  }`}
                >
                  <div className="shortcut-label opacity-75">{shortcut.label}</div>
                  <div className="shortcut-keys flex items-center">
                    {isEditing ? (
                      <div className="flex items-center">
                        {newKeys.map((key, i) => (
                          <Fragment key={i}>
                            <ShortcutButton shortcutKey={key} />
                            {i !== newKeys.length - 1 && <span className="mx-2">+</span>}
                          </Fragment>
                        ))}
                        {!newKeys.length && (
                          <span className="text-font-color-dimmed">{'Press New Shortcut'}</span>
                        )}
                      </div>
                    ) : (
                      <>
                        {shortcut.keys.map((key, i) => (
                          <Fragment key={i}>
                            <ShortcutButton shortcutKey={key} />
                            {i !== shortcut.keys.length - 1 && (
                              <span className="text-font-color-dimmed mx-2">+</span>
                            )}
                          </Fragment>
                        ))}
                        <Button
                          className="m-0 ml-4 p-2"
                          clickHandler={() => {
                            setEditingShortcutId(shortcut.id);
                            setNewKeys(shortcut.keys);
                          }}
                          isDisabled={!!editingShortcutId}
                          iconName="edit"
                          iconClassName="material-icons-round-outlined"
                        />
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </li>
      )),
    [resolvedShortcuts, editingShortcutId, newKeys]
  );

  return (
    <div>
      <div className="title-container text-center text-3xl font-medium">
        {t('appShortcutsPrompt.inAppShortcuts')}
      </div>
      {editingShortcutId && (
        <div className="instruction-text text-font-color-dimmed px-4 text-center text-sm">
          {'Edit your shortcut'}
        </div>
      )}
      <ul className="shortcuts-categories-container px-4">{shortcutCategoryComponents}</ul>
      <div className="mt-4 flex justify-center">
        <Button
          label="RESET"
          iconName="refresh"
          className="button-label-text"
          clickHandler={() => {
            changePromptMenuData(
              true,
              <SensitiveActionConfirmPrompt
                title="Confirm Shortcut Reset"
                content={
                  <div>Are you sure you want to reset all shortcuts to their default settings?</div>
                }
                confirmButton={{
                  label: 'RESET',
                  clickHandler: () => {
                    saveKeyboardShortcuts({});
                    addNewNotifications([
                      {
                        id: 'shortcutsReset',
                        content: <span>All shortcuts have been successfully reset.</span>
                      }
                    ]);
                    changePromptMenuData(false);
                  }
                }}
              />
            );
          }}
        />
      </div>
    </div>
  );
};

export default AppShortcutsPrompt;
