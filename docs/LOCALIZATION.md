# Localizing Nora

Thank you for helping translate Nora! Nora manages all translations through [Crowdin](https://crowdin.com/project/nora), so you can translate and review strings directly in the browser without editing code or using Git.

This guide covers:

1. [Translating on Crowdin](#translating-on-crowdin)
2. [How Nora Syncs with Crowdin](#how-nora-syncs-with-crowdin)
3. [Translation Rules: Placeholders, Plurals & Tags](#translation-rules-placeholders-plurals--tags)
4. [Requesting a New Language](#requesting-a-new-language)
5. [Enabling a Ready Language in the App](#enabling-a-ready-language-in-the-app)

---

## Translating on Crowdin

No coding or Git setup is required:

1. Go to the [Nora Crowdin project](https://crowdin.com/project/nora).
2. Sign in (or create a free Crowdin account).
3. Select your language — if you don't see it listed, [open a GitHub issue](https://github.com/Sandakan/Nora/issues) with the `🌐 translations` label to request it.
4. Click `en.json` to open the editor.
5. Pick an untranslated or unapproved string, enter your translation, and save.
   - Check the context/key name on the side panel if a word is ambiguous (e.g., `play` as a button vs inside a sentence).
   - If Crowdin shows a **QA warning** (yellow/red icon), usually a placeholder or tag was altered — fix it before saving.
6. Proofreaders can review and approve existing suggestions to improve quality.

---

## How Nora Syncs with Crowdin

Nora keeps its English source strings in [`src/renderer/src/assets/locales/en/en.json`](../src/renderer/src/assets/locales/en/en.json) and maps them to Crowdin via [`crowdin.yml`](../crowdin.yml):

- **Source → Crowdin:** Whenever English strings in `en.json` are updated on `master` or `release/*`, the GitHub Action (`.github/workflows/crowdin.yml`) uploads the new source strings to Crowdin.
- **Crowdin → Nora:** Every week (Mondays at `06:00 UTC`) — or on demand — the GitHub Action downloads updated translations to the `l10n_crowdin` branch and opens/updates a pull request.
- **Missing strings:** If a language isn't 100% translated yet, Nora falls back cleanly to English for any missing or empty keys.
- **Naming convention:** Nora uses BCP-47 / Crowdin locale codes for regional variants (e.g., `pt-BR`, `pt-PT`, `zh-CN`) and short two-letter codes for single-region languages (e.g., `de`, `da`, `fr`, `tr`, `vi`, `pl`, `as`).

---

## Translation Rules: Placeholders, Plurals & Tags

Please preserve dynamic tokens and markup **verbatim** so Nora doesn't render broken text:

| Pattern               | Example                                                                         | What to do                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Variables**         | `{{count}}`, `{{title}}`, `{{value}}`                                           | Keep the exact name and **do not add spaces** inside `{{ }}` (use `{{count}}`, not `{{ count }}`).                          |
| **Nested references** | `$t(common.song, {"count":{{count}}})`                                          | Do **not** translate the key name (`common.song`) or JSON field (`"count"`).                                                |
| **UI / HTML tags**    | `<Hyperlink>...</Hyperlink>`, `<Button>...</Button>`, `<By>...</By>`, `<span/>` | Keep tag names, casing, and closing tags identical (`<Hyperlink>`, not `<hyperlink>`). Translate only the text inside them. |
| **Plural keys**       | `song_one`, `song_other`                                                        | Keep key suffixes in English. Languages with extra plural forms (e.g., Polish `_few`, `_many`) can include those forms.     |
| **App name**          | `Nora`                                                                          | Leave brand/product names untranslated.                                                                                     |

---

## Requesting a New Language

Open an issue on [GitHub Issues](https://github.com/Sandakan/Nora/issues) using the `🌐 translations` label. Once enabled on Crowdin, anyone can start translating it in the browser.

Languages are typically enabled in Nora's language selector once they reach high completion (usually ~90%+). Right-to-left (RTL) languages (such as Arabic or Hebrew) may wait for layout verification before being enabled.

---

## Enabling a Ready Language in the App

Once a language is sufficiently translated on Crowdin and synced into `src/renderer/src/assets/locales/<locale>/<locale>.json`, developers/maintainers can wire it into the app:

1. **Check [`crowdin.yml`](../crowdin.yml) mapping (if single-region):**
   - Multi-region codes (`pt-BR`, `pt-PT`, `zh-CN`, `zh-TW`) match `%locale%` automatically.
   - Single-region languages (e.g., `de`, `da`, `ja`, `ko`) need an entry under `languages_mapping.locale` if the folder uses the short two-letter code (e.g., `ja: ja`).

2. **Register in [`src/renderer/src/i18n.ts`](../src/renderer/src/i18n.ts):**
   - Add the locale code to `supportedLanguageCodes`.
   - Add a static dynamic import entry to `lazyLocaleLoaders` (so Vite builds a separate lazy chunk for it).
   - Add a native-language display label to `supportedLanguagesDropdownOptions` (e.g., `{ label: 'Deutsch', value: 'de' }`).

3. **Update [`test/src/renderer/src/i18n.test.ts`](../test/src/renderer/src/i18n.test.ts):**
   - Add the new code to the expected `supportedLanguageCodes` list.
   - Add a lazy-loading assertion for the new locale.

4. **Verify locally:**

   ```bash
   npx vitest run test/src/renderer/src/i18n.test.ts
   npm run typecheck
   npm run lint
   ```

5. **Open a pull request** with those changes.

---

## Questions?

Reach out on [Discord](https://discord.gg/c5rGKnBs4y) or open a [GitHub issue](https://github.com/Sandakan/Nora/issues).
