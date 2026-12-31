import type { MaterialSymbol } from 'material-symbols';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

interface EmptyStateProps {
  iconName: MaterialSymbol;
  title: string;
  description?: string;
  className?: string;
  iconClassName?: string;
  titleClassName?: string;
  children?: ReactNode;
}

const EmptyState = ({
  iconName,
  title,
  description,
  className,
  iconClassName,
  titleClassName,
  children
}: EmptyStateProps) => {
  return (
    <div
      className={twMerge(
        'text-font-color-black dark:text-font-color-white flex h-full w-full flex-col items-center justify-center text-center text-xl',
        className
      )}
    >
      <span
        className={twMerge(
          'material-icons-round-outlined text-font-color-highlight dark:text-dark-font-color-highlight mb-4 text-6xl',
          iconClassName
        )}
        aria-hidden="true"
      >
        {iconName}
      </span>
      <p className={twMerge('text-xl', titleClassName)}>{title}</p>
      {description && <p className="mt-2 text-sm">{description}</p>}
      {children}
    </div>
  );
};

export default EmptyState;
