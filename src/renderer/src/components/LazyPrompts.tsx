import { lazy } from 'react';

export const AppShortcutsPrompt = lazy(() => import('./SettingsPage/AppShortcutsPrompt'));
export const ErrorPrompt = lazy(() => import('./ErrorPrompt'));
export const ReleaseNotesPrompt = lazy(() => import('./ReleaseNotesPrompt/ReleaseNotesPrompt'));
export const SongUnplayableErrorPrompt = lazy(() => import('./SongUnplayableErrorPrompt'));
export const UnsupportedFileMessagePrompt = lazy(() => import('./UnsupportedFileMessagePrompt'));
