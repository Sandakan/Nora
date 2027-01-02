import i18n, { type BackendModule, type i18n as I18nInstance, type ResourceKey } from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './assets/locales/en/en.json';
import type { DropdownOption } from './components/Dropdown';

export const supportedLanguageCodes = [
  'en',
  'tr',
  'vi',
  'pt-BR',
  'pt-PT',
  'fr',
  'as',
  'pl',
  'zh-CN',
  'zh-TW',
  'de',
  'da'
] as const;

export type SupportedLanguageCode = (typeof supportedLanguageCodes)[number];

type LazyLocaleCode = Exclude<SupportedLanguageCode, 'en'>;
type LocaleResourceModule = { default: ResourceKey };
export type LocaleLoaderMap = Partial<Record<string, () => Promise<LocaleResourceModule>>>;

// Explicit static import paths guarantee Vite emits one lazy chunk per locale.
const lazyLocaleLoaders: Record<LazyLocaleCode, () => Promise<LocaleResourceModule>> = {
  tr: () => import('./assets/locales/tr/tr.json'),
  vi: () => import('./assets/locales/vi/vi.json'),
  'pt-BR': () => import('./assets/locales/pt-BR/pt-BR.json'),
  'pt-PT': () => import('./assets/locales/pt-PT/pt-PT.json'),
  fr: () => import('./assets/locales/fr/fr.json'),
  as: () => import('./assets/locales/as/as.json'),
  'zh-CN': () => import('./assets/locales/zh-CN/zh-CN.json'),
  'zh-TW': () => import('./assets/locales/zh-TW/zh-TW.json'),
  pl: () => import('./assets/locales/pl/pl.json'),
  de: () => import('./assets/locales/de/de.json'),
  da: () => import('./assets/locales/da/da.json')
};

export const resources = {
  en: { translation: en }
} as const;

export const supportedLanguagesDropdownOptions: DropdownOption<SupportedLanguageCode>[] = [
  { label: 'English', value: 'en' },
  { label: 'Turkish', value: 'tr' },
  { label: 'Vietnamese', value: 'vi' },
  { label: 'Português (Brasil)', value: 'pt-BR' },
  { label: 'Português (Portugal)', value: 'pt-PT' },
  { label: 'Français', value: 'fr' },
  { label: 'Polski', value: 'pl' },
  { label: 'অসমীয়া', value: 'as' },
  { label: '简体中文', value: 'zh-CN' },
  { label: '繁體中文', value: 'zh-TW' },
  { label: 'Deutsch', value: 'de' },
  { label: 'Dansk', value: 'da' }
];

export function createLazyLocaleBackend(
  loaders: LocaleLoaderMap = lazyLocaleLoaders
): BackendModule {
  return {
    type: 'backend',
    callbackApi: false,
    init() {
      // No setup needed for Vite dynamic-import loaders.
    },
    async read(language: string): Promise<ResourceKey> {
      if (language === 'en') {
        return en;
      }

      const loadLocale = Object.hasOwn(loaders, language) ? loaders[language] : undefined;
      if (!loadLocale) {
        const error = new Error(`Unsupported locale '${language}'`);
        console.warn(`[i18n] ${error.message}. Falling back to 'en'.`);
        throw error;
      }

      try {
        const mod = await loadLocale();
        return mod.default;
      } catch (error: unknown) {
        console.error(`[i18n] Failed to load locale '${language}'. Falling back to 'en'.`, error);
        throw error instanceof Error ? error : new Error(String(error));
      }
    }
  };
}

// eslint-disable-next-line import/no-named-as-default-member
i18n
  .use(createLazyLocaleBackend())
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en } },
    partialBundledLanguages: true,
    load: 'currentOnly',
    lng: 'en',
    fallbackLng: 'en',
    returnEmptyString: false,
    interpolation: { escapeValue: false } // React is safe from xss attacks
  });

/**
 * Switches the active i18next language, retrying any previously failed lazy locale load before
 * reporting success. Returns `true` only when the target language bundle is actually loaded.
 */
export async function changeAppLanguage(
  language: SupportedLanguageCode,
  instance: I18nInstance = i18n
): Promise<boolean> {
  if (language !== 'en' && !instance.hasResourceBundle(language, 'translation')) {
    await instance.reloadResources(language, 'translation');
    if (!instance.hasResourceBundle(language, 'translation')) {
      return false;
    }
  }

  let callbackError: unknown;
  await instance.changeLanguage(language, (err) => {
    callbackError = err;
  });

  if (callbackError) {
    console.warn(`[i18n] Failed to switch language to '${language}'.`, callbackError);
    return false;
  }

  return instance.hasResourceBundle(language, 'translation');
}

export default i18n;
