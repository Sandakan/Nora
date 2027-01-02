import {
  changeAppLanguage,
  createLazyLocaleBackend,
  resources,
  supportedLanguageCodes,
  supportedLanguagesDropdownOptions
} from '@renderer/i18n';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

const createIsolatedI18n = async (loaders?: Parameters<typeof createLazyLocaleBackend>[0]) => {
  const instance = i18next.createInstance();
  await instance.use(createLazyLocaleBackend(loaders)).init({
    // Pass a fresh top-level map because i18next mutates ResourceStore data in place.
    resources: { en: { translation: resources.en.translation } },
    partialBundledLanguages: true,
    load: 'currentOnly',
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false }
  });
  return instance;
};

describe('i18n lazy locale loading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps only en bundled synchronously at startup and exposes all 12 supported languages', async () => {
    const instance = await createIsolatedI18n();

    expect(supportedLanguageCodes).toEqual([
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
    ]);
    expect(supportedLanguagesDropdownOptions.map((o) => o.value)).toEqual(
      expect.arrayContaining([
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
      ])
    );
    expect(instance.hasResourceBundle('en', 'translation')).toBe(true);
    for (const code of supportedLanguageCodes.filter((c) => c !== 'en')) {
      expect(instance.hasResourceBundle(code, 'translation')).toBe(false);
    }
  });

  it('lazily loads pl, as, zh-CN, zh-TW, de, da, and regional pt-BR without requesting base pt or zh', async () => {
    const instance = await createIsolatedI18n();

    await instance.changeLanguage('pl');
    expect(instance.hasResourceBundle('pl', 'translation')).toBe(true);
    expect(instance.t('common.song_one')).toBe('utwór');

    await instance.changeLanguage('as');
    expect(instance.hasResourceBundle('as', 'translation')).toBe(true);
    expect(instance.t('common.song_one')).toBe('গীত');

    await instance.changeLanguage('pt-BR');
    expect(instance.hasResourceBundle('pt-BR', 'translation')).toBe(true);
    expect(instance.hasResourceBundle('pt', 'translation')).toBe(false);
    expect(instance.t('common.song_one')).toBe('música');

    await instance.changeLanguage('zh-CN');
    expect(instance.hasResourceBundle('zh-CN', 'translation')).toBe(true);
    expect(instance.hasResourceBundle('zh', 'translation')).toBe(false);

    await instance.changeLanguage('zh-TW');
    expect(instance.hasResourceBundle('zh-TW', 'translation')).toBe(true);

    await instance.changeLanguage('de');
    expect(instance.hasResourceBundle('de', 'translation')).toBe(true);

    await instance.changeLanguage('da');
    expect(instance.hasResourceBundle('da', 'translation')).toBe(true);
  });

  it('falls back to bundled en for keys missing in a lazily loaded locale', async () => {
    const instance = await createIsolatedI18n();

    await instance.changeLanguage('pl');
    expect(instance.t('common.updateNow')).toBe('Update now');
  });

  it('logs a warning and falls back to en for unsupported language codes', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const instance = await createIsolatedI18n();

    await expect(instance.changeLanguage('xx-invalid')).resolves.toBeTypeOf('function');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Unsupported locale 'xx-invalid'")
    );
    expect(instance.t('common.song_one')).toBe('song');
  });

  it('logs an error and falls back to en when a locale chunk fails to load', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = new Error('Chunk load failed');
    const instance = await createIsolatedI18n({
      pl: () => Promise.reject(boom)
    });

    await expect(instance.changeLanguage('pl')).resolves.toBeTypeOf('function');
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Failed to load locale 'pl'"),
      boom
    );
    expect(instance.hasResourceBundle('pl', 'translation')).toBe(false);
    expect(instance.t('common.song_one')).toBe('song');
  });

  it('serves en immediately without invoking a lazy loader', async () => {
    const enLoader = vi.fn(() => Promise.resolve({ default: { common: { song_one: 'wrong' } } }));
    const instance = await createIsolatedI18n({ en: enLoader });

    await instance.changeLanguage('en');
    expect(enLoader).not.toHaveBeenCalled();
    expect(instance.t('common.song_one')).toBe('song');
  });

  it('changeAppLanguage retries a previously failed locale and only reports success when loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldFail = true;
    const loader = vi.fn(() =>
      shouldFail
        ? Promise.reject(new Error('transient chunk error'))
        : Promise.resolve({ default: { common: { song_one: 'utwór' } } })
    );
    const instance = await createIsolatedI18n({ pl: loader });

    const firstAttempt = await changeAppLanguage('pl', instance);
    expect(firstAttempt).toBe(false);
    expect(instance.hasResourceBundle('pl', 'translation')).toBe(false);

    shouldFail = false;
    const retryAttempt = await changeAppLanguage('pl', instance);
    expect(retryAttempt).toBe(true);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(instance.hasResourceBundle('pl', 'translation')).toBe(true);
    expect(instance.t('common.song_one')).toBe('utwór');
  });
});
