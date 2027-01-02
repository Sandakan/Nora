import { useChangeTheme } from '@renderer/hooks/useChangeTheme';
import { settingsQuery } from '@renderer/queries/settings';
import { store } from '@renderer/store/store';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-store';
import { type KeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import Button from '../../Button';

const ChangeThemeBtn = () => {
  const {
    data: { isDarkMode }
  } = useSuspenseQuery({
    ...settingsQuery.all,
    select: (data) => ({ isDarkMode: data.isDarkMode })
  });
  const bodyBackgroundImage = useSelector(store, (state) => state.bodyBackgroundImage);
  const { changeAppTheme, applyOptimisticTheme } = useChangeTheme();

  const { t } = useTranslation();

  const handleThemeChange = (
    e: ReactMouseEvent<HTMLButtonElement, MouseEvent> | KeyboardEvent<HTMLButtonElement>
  ) => {
    const nextTheme: AppTheme = isDarkMode ? 'light' : 'dark';

    if (
      !document.startViewTransition ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      changeAppTheme(nextTheme);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const root = document.documentElement;
    root.classList.add('theme-transition');

    const transition = document.startViewTransition(() => {
      flushSync(() => {
        applyOptimisticTheme(nextTheme);
      });
      changeAppTheme(nextTheme);
    });

    transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`]
          },
          {
            duration: 500,
            easing: 'ease-in-out',
            pseudoElement: '::view-transition-new(root)'
          }
        );
      })
      .catch(() => {
        // Transition may be skipped or aborted by another navigation/theme change
      });

    transition.finished
      .finally(() => {
        root.classList.remove('theme-transition');
      })
      .catch(() => {
        // Ignore rejected transition completion
      });
  };

  return (
    <Button
      className={`change-theme-btn hover:bg-background-color-2 hover:text-font-color-highlight dark:hover:bg-dark-background-color-2 dark:hover:text-font-color-highlight !mr-1 flex cursor-pointer items-center justify-center rounded-md !border-0 bg-transparent !px-3 !py-1 text-center text-xl outline-offset-1 transition-[color,background] ease-in-out focus-visible:!outline dark:bg-transparent ${
        bodyBackgroundImage && 'text-font-color-white! hover:text-font-color-highlight!'
      }`}
      clickHandler={handleThemeChange}
      tooltipLabel={t('titleBar.changeTheme')}
      iconName={isDarkMode ? 'wb_sunny' : 'dark_mode'}
      iconClassName="material-icons-round icon text-center text-xl leading-none transition-[background] ease-in-out"
    />
  );
};

export default ChangeThemeBtn;
