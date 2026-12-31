import type { MaterialSymbol } from 'material-symbols';
import { useMemo } from 'react';

import Button, { type ButtonProps } from '../Button';
import EmptyState from '../EmptyState';

interface NoLyricsProp {
  title: string;
  description: string;
  iconName: MaterialSymbol;
  buttons?: ButtonProps[];
}

const NoLyrics = ({ title, iconName, description, buttons = [] }: NoLyricsProp) => {
  const buttonComponents = useMemo(() => {
    return buttons.map((button, i) => {
      return <Button key={i} {...button} />;
    });
  }, [buttons]);

  return (
    <EmptyState
      iconName={iconName}
      title={title}
      description={description}
      className="no-lyrics-container text-font-color-black/75 dark:text-font-color-white/60"
      titleClassName="text-font-color-highlight dark:text-dark-font-color-highlight text-2xl font-medium"
    >
      {buttons.length > 0 && (
        <div className="buttons-container mt-4 flex items-center justify-center">
          {buttonComponents}
        </div>
      )}
    </EmptyState>
  );
};

export default NoLyrics;
