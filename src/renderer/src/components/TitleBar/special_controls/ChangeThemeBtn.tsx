import { settingsQuery } from '@renderer/queries/settings';
import { store } from '@renderer/store/store';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-store';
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

  const { t } = useTranslation();

  return (
    <Button
      className={`change-theme-btn hover:bg-background-color-2 hover:text-font-color-highlight dark:hover:bg-dark-background-color-2 dark:hover:text-font-color-highlight !mr-1 flex cursor-pointer items-center justify-center rounded-md !border-0 bg-transparent !px-3 !py-1 text-center text-xl outline-offset-1 transition-[color,background] ease-in-out focus-visible:!outline dark:bg-transparent ${
        bodyBackgroundImage && 'text-font-color-white! hover:text-font-color-highlight!'
      }`}
      clickHandler={() => window.api.theme.changeAppTheme()}
      tooltipLabel={t('titleBar.changeTheme')}
      iconName={isDarkMode ? 'wb_sunny' : 'dark_mode'}
      iconClassName="material-icons-round icon text-center text-xl leading-none transition-[background] ease-in-out"
    />
  );
};

export default ChangeThemeBtn;
