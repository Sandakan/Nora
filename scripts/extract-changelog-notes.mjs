import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const RAW_REPO_BASE_URL = 'https://raw.githubusercontent.com/Sandakan/Nora/master/';
const FULL_CHANGELOG_FOOTER =
  'Full Changelog: https://github.com/Sandakan/Nora/blob/master/CHANGELOG.md';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const RELEASE_NOTICES = [
  {
    key: 'prerelease',
    label: 'Pre-release notice (enable for alpha/beta/rc)',
    body: `> [!CAUTION]
> This is a pre-release software. Expect bugs.`
  },
  {
    key: 'db-reset',
    label: 'Database upgrade / reset notice',
    body: `> [!CAUTION]
> The database of the app was upgraded to a newer version that may break the app if you've installed an alpha build previously. Follow the following steps to delete the app data folder of the app to resolve this.
>
> **KEEP IN MIND THAT THIS WILL DELETE THE USER DATA OF THE APP.**
>
> - **Windows**
>   On Windows, Electron apps store their data in the \`%AppData%\` folder (usually under your user profile).
>
>   1. Press \`Win + R\` to open the Run dialog.
>   2. Type \`%AppData%\` and hit **Enter**.
>   3. Locate the folder named \`nora\`.
>   4. Right-click and **Delete** it.
> - **Linux**
>   On Linux, Electron apps store their data in the \`~/.config/nora\` folder.
>
>   1. Open the terminal.
>   2. Navigate to the folder using the command \`cd ~/.config/nora\`.
>   3. Delete the folder using the command \`rm -rf ~/.config/nora\`.
> - **macOS**
>   On macOS, Electron apps store their data in the \`~/Library/Application Support/nora\` folder.
>
>   1. Open the terminal.
>   2. Navigate to the folder using the command \`cd "~/Library/Application Support/nora"\`.
>   3. Delete the folder using the command \`rm -rf "~/Library/Application Support/nora"\`.`
  },
  {
    key: 'incomplete-major',
    label: 'Incomplete major-version notice',
    body: `> [!IMPORTANT]
> This version doesn't support most of the functionalities in the previous major version. I created this release to show what I've been upto this whole time.`
  },
  {
    key: 'linux-untested',
    label: 'Linux testing warning',
    body: `> [!WARNING]
> This app has currently only been tested on \`Windows\` and \`MacOS\`. App could be have some bugs on \`Linux\`. Testers are welcome.`
  },
  {
    key: 'macos-unsigned',
    label: 'macOS unsigned build Gatekeeper workaround',
    body: `> [!NOTE]
> **macOS Unsigned Build:** Nora's macOS builds are not Apple-notarized. If Gatekeeper blocks launch or shows *"Nora is damaged and can't be opened"*, run:
> \`\`\`bash
> xattr -cr /Applications/Nora.app
> \`\`\``
  }
];

/**
 * Parses `<!-- release-flags: flag1, flag2 -->` directives from markdown and returns `{ flags:
 * Set<string>, cleanedMarkdown: string }`.
 */
export function parseReleaseFlags(markdown) {
  const flags = new Set();
  const cleanedMarkdown = markdown.replace(
    /<!--\s*release-flags:\s*([^>]+?)\s*-->/gi,
    (_match, flagList) => {
      for (const rawFlag of flagList.split(/[,\s]+/)) {
        const normalized = rawFlag.trim().toLowerCase();
        if (normalized) flags.add(normalized);
      }
      return '';
    }
  );
  return { flags, cleanedMarkdown };
}

/**
 * Renders all release notice callouts, wrapping disabled ones in HTML comments so they remain
 * hidden on GitHub unless uncommented in the draft release editor.
 */
export function renderReleaseNotices(enabledFlags) {
  return RELEASE_NOTICES.map(({ key, label, body }) => {
    if (enabledFlags.has(key)) {
      return body;
    }
    return `<!-- [disabled: ${label} — remove comment tags to enable]\n${body}\n-->`;
  }).join('\n\n');
}

/**
 * Extracts the release notes section for `version` from Keep a Changelog markdown, prepending gated
 * release callout blocks.
 */
export function extractChangelogNotes(markdown, version, options = {}) {
  if (!version) return '';

  const normalizedVersion = version.replace(/^v/i, '').trim();
  if (!normalizedVersion) return '';

  const lines = (markdown || '').split(/\r?\n/);
  const headingRegex = new RegExp(
    `^##\\s+\\[${escapeRegExp(normalizedVersion)}\\](?:\\s+-\\s+.*)?$`
  );
  const nextSectionRegex = /^(##\s+\[|\[[^\]]+\]:\s+https?:\/\/)/;

  let capturing = false;
  const capturedLines = [];

  for (const line of lines) {
    if (!capturing) {
      if (headingRegex.test(line.trim())) {
        capturing = true;
      }
      continue;
    }

    if (nextSectionRegex.test(line.trim())) {
      break;
    }

    capturedLines.push(line);
  }

  const rawSection = capturing ? capturedLines.join('\n') : '';
  const { flags: sectionFlags, cleanedMarkdown } = parseReleaseFlags(rawSection);

  const enabledFlags = new Set(sectionFlags);
  if (
    options.prerelease === true ||
    (/-(alpha|beta|rc)/i.test(normalizedVersion) && options.prerelease !== false)
  ) {
    enabledFlags.add('prerelease');
  }
  if (options.dbReset) enabledFlags.add('db-reset');
  if (options.incompleteMajor) enabledFlags.add('incomplete-major');
  if (options.linuxUntested) enabledFlags.add('linux-untested');
  if (options.macosUnsigned !== false && !sectionFlags.has('macos-signed')) {
    enabledFlags.add('macos-unsigned');
  }

  const noticesBlock = renderReleaseNotices(enabledFlags);
  const formattedNotes = cleanedMarkdown
    .replace(/!\[([^\]]*)\]\((?!https?:\/\/)([^)]+)\)/g, (_match, alt, relPath) => {
      const cleanPath = relPath.replace(/^\/+/, '');
      return `![${alt}](${RAW_REPO_BASE_URL}${cleanPath})`;
    })
    .trim();

  if (!formattedNotes) {
    return `${noticesBlock}\n\n${FULL_CHANGELOG_FOOTER}`;
  }

  return `${noticesBlock}\n\n${formattedNotes}\n\n${FULL_CHANGELOG_FOOTER}`;
}

function parseCliArgs(argv) {
  const positional = [];
  const options = {};

  for (const arg of argv) {
    if (arg.startsWith('--prerelease=')) {
      options.prerelease = arg.split('=')[1] === 'true';
    } else if (arg === '--prerelease') {
      options.prerelease = true;
    } else if (arg === '--db-reset') {
      options.dbReset = true;
    } else if (arg === '--incomplete-major') {
      options.incompleteMajor = true;
    } else if (arg === '--linux-untested') {
      options.linuxUntested = true;
    } else if (arg === '--macos-signed') {
      options.macosUnsigned = false;
    } else {
      positional.push(arg);
    }
  }

  return { positional, options };
}

function runCli() {
  const { positional, options } = parseCliArgs(process.argv.slice(2));
  const [version, outputPath = 'release-notes.md', changelogPath = 'CHANGELOG.md'] = positional;

  if (!version) {
    console.error(
      'Usage: node scripts/extract-changelog-notes.mjs <version> [outputPath] [changelogPath] [--prerelease[=true|false]] [--db-reset] [--incomplete-major] [--linux-untested] [--macos-signed]'
    );
    process.exit(1);
  }

  const resolvedChangelog = path.resolve(changelogPath);
  const markdown = fs.existsSync(resolvedChangelog)
    ? fs.readFileSync(resolvedChangelog, 'utf8')
    : '';

  const notes = extractChangelogNotes(markdown, version, options);
  fs.writeFileSync(path.resolve(outputPath), notes ? `${notes}\n` : '', 'utf8');

  console.log(`Generated release notes for ${version} at ${outputPath}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
