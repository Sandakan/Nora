import { store } from '@renderer/store/store';
import { useStore } from '@tanstack/react-store';
import { useTranslation } from 'react-i18next';

import Hyperlink from '../Hyperlink';

interface OnlineTagsAndStatsProps {
  title?: string;
  tags?: Tag[];
  stats?: ListenBrainzStats;
  listenBrainzUrl?: string;
  musicBrainzUrl?: string;
  className?: string;
}

const OnlineTagsAndStats = ({
  title,
  tags = [],
  stats,
  listenBrainzUrl,
  musicBrainzUrl,
  className = ''
}: OnlineTagsAndStatsProps) => {
  const bodyBackgroundImage = useStore(store, (state) => state.bodyBackgroundImage);
  const { t } = useTranslation();

  const hasTags = tags.length > 0;
  const hasStats = Boolean(
    stats && (stats.totalListenCount !== undefined || stats.totalUserCount !== undefined)
  );
  const hasLinks = Boolean(listenBrainzUrl || musicBrainzUrl);

  if (!hasTags && !hasStats && !hasLinks) return null;

  return (
    <div
      className={`listenbrainz-info-container appear-from-bottom text-font-color-black dark:text-font-color-white relative z-10 m-4 rounded-lg p-4 shadow-md ${
        bodyBackgroundImage
          ? 'bg-background-color-2/70 dark:bg-dark-background-color-2/70 backdrop-blur-md'
          : 'bg-background-color-2 dark:bg-dark-background-color-2'
      } ${className}`}
    >
      <h3 className="text-font-color-highlight dark:text-dark-font-color-highlight mb-2 text-xl font-medium">
        {title ?? t('listenBrainz.onlineInfo', 'ListenBrainz')}
      </h3>

      {(hasStats || hasLinks) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          {stats?.totalListenCount !== undefined && (
            <span className="flex items-center gap-1.5">
              <span className="material-icons-round-outlined text-font-color-highlight dark:text-dark-font-color-highlight text-base">
                headphones
              </span>
              {t('listenBrainz.globalListens', '{{total}} global listens', {
                total: stats.totalListenCount.toLocaleString()
              })}
            </span>
          )}
          {stats?.totalUserCount !== undefined && (
            <span className="flex items-center gap-1.5">
              <span className="material-icons-round-outlined text-font-color-highlight dark:text-dark-font-color-highlight text-base">
                group
              </span>
              {t('listenBrainz.globalListeners', '{{total}} global listeners', {
                total: stats.totalUserCount.toLocaleString()
              })}
            </span>
          )}
          {listenBrainzUrl && (
            <Hyperlink
              label={t('listenBrainz.viewOnListenBrainz', 'View on ListenBrainz')}
              link={listenBrainzUrl}
              linkTitle={t('listenBrainz.viewOnListenBrainz', 'View on ListenBrainz')}
            />
          )}
          {musicBrainzUrl && (
            <Hyperlink
              label={t('listenBrainz.viewOnMusicBrainz', 'View on MusicBrainz')}
              link={musicBrainzUrl}
              linkTitle={t('listenBrainz.viewOnMusicBrainz', 'View on MusicBrainz')}
            />
          )}
        </div>
      )}

      {hasTags && (
        <div className="mt-4 flex flex-wrap gap-y-1">
          {tags.map((tag) => (
            <Hyperlink
              key={tag.name}
              label={`#${tag.name}`}
              link={
                tag.url ?? `https://listenbrainz.org/explore/tag/${encodeURIComponent(tag.name)}`
              }
              linkTitle={t('listenBrainz.goToTag', 'Explore #{{name}} on ListenBrainz', {
                name: tag.name
              })}
              className="mr-4 last:mr-0"
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default OnlineTagsAndStats;
