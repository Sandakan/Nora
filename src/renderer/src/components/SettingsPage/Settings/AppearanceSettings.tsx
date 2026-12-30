/* eslint-disable jsx-a11y/no-noninteractive-element-interactions */
/* eslint-disable jsx-a11y/no-noninteractive-tabindex */

import { useChangeTheme } from '@renderer/hooks/useChangeTheme';
import { useUiPreferences } from '@renderer/hooks/useSettings';
import { settingsQuery } from '@renderer/queries/settings';
import { store } from '@renderer/store/store';
import { useQuery } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-store';
import { type KeyboardEvent, type MouseEvent as ReactMouseEvent, useCallback } from 'react';
import { startThemeTransition } from '@renderer/utils/themeTransition';
import { useTranslation } from 'react-i18next';

import HomeImgDark from '../../../assets/images/webp/home-skeleton-dark.webp';
import HomeImgLightDark from '../../../assets/images/webp/home-skeleton-light-dark.webp';
import HomeImgLight from '../../../assets/images/webp/home-skeleton-light.webp';
import Checkbox from '../../Checkbox';
import Img from '../../Img';
import DynamicThemeSettings from './DynamicThemeSettings';

const ThemeSettings = () => {
  const { data: userSettings } = useQuery(settingsQuery.all);
  const { changeAppTheme } = useChangeTheme();

  const currentSongPaletteData = useSelector(store, (state) => state.currentSongData?.paletteData);
  const { preferences, setPreference } = useUiPreferences();
  const enableImageBasedDynamicThemes = preferences.enableImageBasedDynamicThemes;

  const { t } = useTranslation();

  const focusInput = useCallback((e: KeyboardEvent<HTMLLabelElement>) => {
    if (e.key === 'Enter') {
      const inputId = e.currentTarget.htmlFor;
      const inputElement = document.getElementById(inputId);
      inputElement?.click();
    }
  }, []);

  return userSettings ? (
    <li
      className="main-container appearance-settings-container mb-16"
      id="appearance-settings-container"
    >
      <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight mt-1 mb-4 flex items-center text-2xl font-medium">
        <span className="material-icons-round-outlined mr-2">dark_mode</span>
        {t('settingsPage.appearance')}
      </div>
      <ul className="marker:bg-font-color-highlight dark:marker:bg-dark-font-color-highlight list-disc pl-6">
        <li>
          <div className="description">{t('settingsPage.changeTheme')}</div>
          <div className="theme-change-radio-btns flex max-w-3xl items-center justify-between pt-4 pl-4">
            <label
              htmlFor="lightThemeRadioBtn"
              tabIndex={0}
              className={`theme-change-radio-btn bg-background-color-2/75 hover:bg-background-color-2 dark:bg-dark-background-color-2/75 dark:hover:bg-dark-background-color-2 mb-2 flex cursor-pointer flex-col items-center rounded-md p-6 outline-offset-1 focus-within:outline-2 ${
                !userSettings.useSystemTheme &&
                !userSettings.isDarkMode &&
                'bg-background-color-3! dark:bg-dark-background-color-3!'
              }`}
              onKeyDown={focusInput}
            >
              <input
                type="radio"
                name="theme"
                className="peer invisible absolute -left-[9999px] mr-4"
                value="lightTheme"
                id="lightThemeRadioBtn"
                defaultChecked={!userSettings.useSystemTheme && !userSettings.isDarkMode}
                onClick={(e: ReactMouseEvent<HTMLInputElement>) =>
                  startThemeTransition(e.currentTarget.parentElement, userSettings.isDarkMode, () =>
                    changeAppTheme('light')
                  )
                }
              />
              <Img loading="eager" src={HomeImgLight} className="h-24 w-40 shadow-md" />
              <span className="peer-checked:text-font-color-black! dark:peer-checked:text-font-color-black! mt-4">
                {t('settingsPage.lightTheme')}
              </span>
            </label>

            <label
              htmlFor="darkThemeRadioBtn"
              tabIndex={0}
              className={`theme-change-radio-btn bg-background-color-2/75 hover:bg-background-color-2 dark:bg-dark-background-color-2/75 dark:hover:bg-dark-background-color-2 mb-2 flex cursor-pointer flex-col items-center rounded-md p-6 outline-offset-1 focus-within:outline-2 ${
                !userSettings.useSystemTheme &&
                userSettings.isDarkMode &&
                'bg-background-color-3! dark:bg-dark-background-color-3!'
              }`}
              onKeyDown={focusInput}
            >
              <input
                type="radio"
                name="theme"
                className="peer invisible absolute -left-[9999px] mr-4"
                value="darkTheme"
                id="darkThemeRadioBtn"
                defaultChecked={!userSettings.useSystemTheme && userSettings.isDarkMode}
                onClick={(e: ReactMouseEvent<HTMLInputElement>) =>
                  startThemeTransition(e.currentTarget.parentElement, userSettings.isDarkMode, () =>
                    changeAppTheme('dark')
                  )
                }
              />
              <Img loading="eager" src={HomeImgDark} className="h-24 w-40 shadow-md" />
              <span className="peer-checked:text-font-color-black! dark:peer-checked:text-font-color-black! mt-4">
                {t('settingsPage.darkTheme')}
              </span>
            </label>

            <label
              htmlFor="systemThemeRadioBtn"
              tabIndex={0}
              className={`theme-change-radio-btn hover:bg-background-color bg-background-color-2/75 dark:bg-dark-background-color-2/75 dark:hover:bg-dark-background-color-2 mb-2 flex cursor-pointer flex-col items-center rounded-md p-6 outline-offset-1 focus-within:outline-2 ${
                userSettings.useSystemTheme &&
                'bg-background-color-3! dark:bg-dark-background-color-3!'
              } `}
              onKeyDown={focusInput}
            >
              <input
                type="radio"
                name="theme"
                className="peer invisible absolute -left-[9999px] mr-4"
                value="systemTheme"
                id="systemThemeRadioBtn"
                defaultChecked={userSettings.useSystemTheme}
                onClick={(e: ReactMouseEvent<HTMLInputElement>) =>
                  startThemeTransition(e.currentTarget.parentElement, userSettings.isDarkMode, () =>
                    changeAppTheme('system')
                  )
                }
              />
              <Img loading="eager" src={HomeImgLightDark} className="h-24 w-40 shadow-md" />
              <span className="peer-checked:text-font-color-black! dark:peer-checked:text-font-color-black! mt-4">
                {t('settingsPage.systemTheme')}
              </span>
            </label>
          </div>
        </li>
        <li className="secondary-container enable-image-based-dynamic-themes mb-4">
          <div className="description">
            {t('settingsPage.enableImageBasedDynamicThemesDescription')}
          </div>
          <Checkbox
            id="toggleEnableImageBasedDynamicThemes"
            isChecked={enableImageBasedDynamicThemes}
            checkedStateUpdateFunction={(state) => {
              const inputEl = document.getElementById('toggleEnableImageBasedDynamicThemes');
              const rawRect = inputEl?.getBoundingClientRect();
              const originEl =
                rawRect && (rawRect.width > 0 || rawRect.height > 0)
                  ? inputEl
                  : (inputEl?.closest('label') ?? inputEl?.parentElement ?? null);
              if (
                !originEl ||
                !document.startViewTransition ||
                window.matchMedia('(prefers-reduced-motion: reduce)').matches
              ) {
                setPreference('enableImageBasedDynamicThemes', state);
                return;
              }

              const rect = originEl.getBoundingClientRect();
              const x = rect.left + rect.width / 2;
              const y = rect.top + rect.height / 2;
              const endRadius = Math.hypot(
                Math.max(x, window.innerWidth - x),
                Math.max(y, window.innerHeight - y)
              );

              const transition = document.startViewTransition(() => {
                setPreference('enableImageBasedDynamicThemes', state);
                return new Promise<void>((resolve) =>
                  requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
                );
              });

              transition.ready.then(() => {
                document.documentElement.animate(
                  {
                    clipPath: [
                      `circle(0px at ${x}px ${y}px)`,
                      `circle(${endRadius}px at ${x}px ${y}px)`
                    ]
                  },
                  {
                    duration: 500,
                    easing: 'ease-in-out',
                    pseudoElement: '::view-transition-new(root)'
                  }
                );
              });
            }}
            labelContent={t('settingsPage.enableImageBasedDynamicThemes')}
          />
          {enableImageBasedDynamicThemes && currentSongPaletteData && (
            <DynamicThemeSettings palette={currentSongPaletteData} />
          )}
        </li>
      </ul>
    </li>
  ) : null;
};

export default ThemeSettings;
