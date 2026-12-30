import {
  createNavigationHistoryTracker,
  getNavigationHistoryTracker
} from '@renderer/other/navigationHistory';
import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';

describe('navigationHistory', () => {
  it('starts with canGoBack and canGoForward false at index 0', () => {
    const history = createMemoryHistory({ initialEntries: ['/main-player/home'] });
    const tracker = createNavigationHistoryTracker(history);

    expect(tracker.getSnapshot()).toEqual({
      currentIndex: 0,
      maxIndex: 0,
      canGoBack: false,
      canGoForward: false
    });

    tracker.destroy();
  });

  it('tracks push, back, and forward accurately', () => {
    const history = createMemoryHistory({ initialEntries: ['/main-player/home'] });
    const tracker = createNavigationHistoryTracker(history);

    history.push('/main-player/songs');
    expect(tracker.getSnapshot()).toEqual({
      currentIndex: 1,
      maxIndex: 1,
      canGoBack: true,
      canGoForward: false
    });

    history.push('/main-player/albums');
    expect(tracker.getSnapshot()).toEqual({
      currentIndex: 2,
      maxIndex: 2,
      canGoBack: true,
      canGoForward: false
    });

    tracker.goBack();
    expect(tracker.getSnapshot()).toEqual({
      currentIndex: 1,
      maxIndex: 2,
      canGoBack: true,
      canGoForward: true
    });

    tracker.goForward();
    expect(tracker.getSnapshot()).toEqual({
      currentIndex: 2,
      maxIndex: 2,
      canGoBack: true,
      canGoForward: false
    });

    tracker.destroy();
  });

  it('truncates forward stack on push after back', () => {
    const history = createMemoryHistory({ initialEntries: ['/main-player/home'] });
    const tracker = createNavigationHistoryTracker(history);

    history.push('/main-player/songs');
    history.push('/main-player/albums');
    tracker.goBack();

    expect(tracker.getSnapshot().canGoForward).toBe(true);

    history.push('/main-player/artists');
    expect(tracker.getSnapshot()).toEqual({
      currentIndex: 2,
      maxIndex: 2,
      canGoBack: true,
      canGoForward: false
    });

    tracker.destroy();
  });

  it('preserves forward stack on replace after back', () => {
    const history = createMemoryHistory({ initialEntries: ['/main-player/home'] });
    const tracker = createNavigationHistoryTracker(history);

    history.push('/main-player/songs');
    history.push('/main-player/albums');
    tracker.goBack();

    history.replace('/main-player/songs?sort=title');
    expect(tracker.getSnapshot()).toEqual({
      currentIndex: 1,
      maxIndex: 2,
      canGoBack: true,
      canGoForward: true
    });

    tracker.destroy();
  });

  it('no-ops safely when calling goBack or goForward at bounds', () => {
    const history = createMemoryHistory({ initialEntries: ['/main-player/home'] });
    const backSpy = vi.spyOn(history, 'back');
    const forwardSpy = vi.spyOn(history, 'forward');
    const tracker = createNavigationHistoryTracker(history);

    tracker.goBack();
    tracker.goForward();

    expect(backSpy).not.toHaveBeenCalled();
    expect(forwardSpy).not.toHaveBeenCalled();

    tracker.destroy();
  });

  it('keeps snapshot referentially stable and notifies subscribers on change', () => {
    const history = createMemoryHistory({ initialEntries: ['/main-player/home'] });
    const tracker = createNavigationHistoryTracker(history);
    const listener = vi.fn();
    const unsubscribe = tracker.subscribe(listener);

    const initialSnapshot = tracker.getSnapshot();
    expect(tracker.getSnapshot()).toBe(initialSnapshot);

    history.push('/main-player/songs');
    expect(listener).toHaveBeenCalledTimes(1);
    const afterPushSnapshot = tracker.getSnapshot();
    expect(afterPushSnapshot).not.toBe(initialSnapshot);

    // Replacing at the same index does not change currentIndex or maxIndex.
    history.replace('/main-player/songs?sort=title');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(tracker.getSnapshot()).toBe(afterPushSnapshot);

    unsubscribe();
    history.push('/main-player/albums');
    expect(listener).toHaveBeenCalledTimes(1);

    tracker.destroy();
  });

  it('stops listening to history after destroy', () => {
    const history = createMemoryHistory({ initialEntries: ['/main-player/home'] });
    const tracker = createNavigationHistoryTracker(history);
    const listener = vi.fn();
    tracker.subscribe(listener);

    tracker.destroy();
    history.push('/main-player/songs');

    expect(listener).not.toHaveBeenCalled();
    expect(tracker.getSnapshot().currentIndex).toBe(0);
  });

  it('returns the same tracker instance per RouterHistory via WeakMap', () => {
    const history = createMemoryHistory({ initialEntries: ['/main-player/home'] });
    const first = getNavigationHistoryTracker(history);
    const second = getNavigationHistoryTracker(history);

    expect(first).toBe(second);

    first.destroy();
  });
});
