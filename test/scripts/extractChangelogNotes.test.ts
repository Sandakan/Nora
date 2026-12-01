import { describe, expect, it } from 'vitest';

import {
  extractChangelogNotes,
  parseReleaseFlags
} from '../../scripts/extract-changelog-notes.mjs';

const sampleChangelog = `# Changelog

## [Unreleased]

## [4.0.0-alpha.7] - 2026-11-30

<!-- release-flags: db-reset, linux-untested -->

![Nora v4.0.0-alpha.7 artwork](resources/other/release%20artworks/whats-new-v4.0.0-alpha.7.webp)

### Added

- Added Check for updates button.

### Fixed

- Fixed unresponsive notification buttons.

## [4.0.0-stable] - 2026-12-15

<!-- release-flags: macos-signed -->

### Added

- Stable release.

[Unreleased]: https://github.com/Sandakan/Nora/compare/v4.0.0-stable...HEAD
[4.0.0-stable]: https://github.com/Sandakan/Nora/compare/v4.0.0-alpha.7...v4.0.0-stable
`;

describe('parseReleaseFlags', () => {
  it('parses comma/space-separated flags and strips the directive', () => {
    const { flags, cleanedMarkdown } = parseReleaseFlags(
      '<!-- release-flags: db-reset, linux-untested -->\n### Added\n- Item'
    );
    expect(flags.has('db-reset')).toBe(true);
    expect(flags.has('linux-untested')).toBe(true);
    expect(cleanedMarkdown).not.toContain('release-flags');
    expect(cleanedMarkdown).toContain('### Added');
  });
});

describe('extractChangelogNotes', () => {
  it('auto-enables prerelease, applies release-flags, and comments out disabled blocks', () => {
    const notes = extractChangelogNotes(sampleChangelog, 'v4.0.0-alpha.7');
    expect(notes).toContain('This is a pre-release software. Expect bugs.');
    expect(notes).toContain('The database of the app was upgraded to a newer version');
    expect(notes).toContain('This app has currently only been tested on `Windows` and `MacOS`.');
    expect(notes).toContain('xattr -cr /Applications/Nora.app');
    expect(notes).toContain(
      '<!-- [disabled: Incomplete major-version notice — remove comment tags to enable]'
    );
    expect(notes).not.toContain('release-flags:');
    expect(notes).toContain(
      '![Nora v4.0.0-alpha.7 artwork](https://raw.githubusercontent.com/Sandakan/Nora/master/resources/other/release%20artworks/whats-new-v4.0.0-alpha.7.webp)'
    );
    expect(notes).not.toContain('- Stable release.');
    expect(
      notes.endsWith('Full Changelog: https://github.com/Sandakan/Nora/blob/master/CHANGELOG.md')
    ).toBe(true);
  });

  it('comments out prerelease and macos-unsigned when stable and macos-signed is set', () => {
    const notes = extractChangelogNotes(sampleChangelog, '4.0.0-stable');
    expect(notes).toContain(
      '<!-- [disabled: Pre-release notice (enable for alpha/beta/rc) — remove comment tags to enable]'
    );
    expect(notes).toContain(
      '<!-- [disabled: macOS unsigned build Gatekeeper workaround — remove comment tags to enable]'
    );
    expect(notes).toContain('- Stable release.');
    expect(notes).not.toContain('[Unreleased]:');
  });

  it('still emits gated notices when version section is missing', () => {
    const notes = extractChangelogNotes(sampleChangelog, '9.9.9-alpha.1');
    expect(notes).toContain('This is a pre-release software. Expect bugs.');
  });
});
