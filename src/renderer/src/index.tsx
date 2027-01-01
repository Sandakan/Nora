import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, RouterProvider, createHashHistory, createRouter } from '@tanstack/react-router';
import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';

import i18n from './i18n';
import { getNavigationHistoryTracker } from './other/navigationHistory';
import { settingsQuery } from './queries/settings';
import { userPreferencesQuery } from './queries/userPreferences';
// Import the generated route tree
import { routeTree } from './routeTree.gen';

const ReactQueryDevtools = import.meta.env.DEV
  ? lazy(() =>
      import('@tanstack/react-query-devtools').then((mod) => ({
        default: mod.ReactQueryDevtools
      }))
    )
  : null;

// Create a new router instance
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false, // default: true
      staleTime: 1000 * 60 * 1, // 1 minute
      gcTime: 1000 * 60 * 2 // 2 minutes (down from 5 minutes default) to trim unused route caches
    }
  }
});

const history = createHashHistory();
getNavigationHistoryTracker(history);
// Create a new router instance
export const router = createRouter({
  routeTree,
  history,
  notFoundMode: 'root',
  scrollRestoration: true,
  context: { queryClient },
  defaultPreload: 'intent',
  defaultPreloadDelay: 100,
  defaultPreloadStaleTime: 0,
  defaultViewTransition: false,
  defaultPendingMs: 1000, // Show pending component if loader exceeds 1 second
  defaultPendingMinMs: 500, // Ensure pending component is shown for at least 500ms
  // hydrate: (dehydrated) => {
  //   hydrate(queryClient, dehydrated.queryClientState);
  // },
  // dehydrate: () => {
  //   return { dehydratedState: dehydrate(queryClient) };
  // },
  defaultPendingComponent: () => {
    return (
      <div className="flex h-screen flex-col items-center justify-center">
        <span className="border-primary-button-background-color h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"></span>
      </div>
    );
  },
  defaultNotFoundComponent: () => {
    return (
      <div className="flex h-screen flex-col items-center justify-center">
        <h1 className="text-3xl font-semibold">404 Not Found</h1>
        <Link
          to="/main-player/home"
          className="btn btn-primary bg-primary-button-background-color mt-4 rounded-md px-4 py-2"
        >
          Home
        </Link>
      </div>
    );
  }
});

// Register the router instance for type safety
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const container = document.getElementById('root') as HTMLElement;
const root = createRoot(container);

let lastPlayerType: PlayerTypes | undefined;
router.subscribe('onRendered', () => {
  const nextPlayerType: PlayerTypes = location.href.includes('/fullscreen-player')
    ? 'full'
    : location.href.includes('/mini-player')
      ? 'mini'
      : 'normal';

  if (nextPlayerType !== lastPlayerType) {
    lastPlayerType = nextPlayerType;
    void window.api.windowControls.changePlayerType(nextPlayerType);
  }
});

async function bootstrap() {
  try {
    const [settingsResult] = await Promise.allSettled([
      queryClient.query({
        ...settingsQuery.all,
        staleTime: Infinity
      }),
      queryClient.query({
        ...userPreferencesQuery.keyboardShortcuts,
        staleTime: Infinity
      })
    ]);

    if (settingsResult.status === 'fulfilled' && settingsResult.value?.language) {
      const requestedLanguage = settingsResult.value.language;
      try {
        await i18n.changeLanguage(requestedLanguage);
      } catch (langError) {
        console.warn(
          `[i18n] Failed to switch to language '${requestedLanguage}'. Falling back to 'en'.`,
          langError
        );
        await i18n.changeLanguage('en');
      }
    }
  } catch (error) {
    console.error('Failed during renderer bootstrap preloading:', error);
  } finally {
    root.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
          {ReactQueryDevtools && (
            <Suspense fallback={null}>
              <ReactQueryDevtools />
            </Suspense>
          )}
        </QueryClientProvider>
      </StrictMode>
    );
  }
}

bootstrap().catch((error) => {
  console.error('Fatal error during renderer bootstrap:', error);
});
