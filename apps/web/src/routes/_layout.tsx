import { Suspense, useState } from 'react';
import {
  Outlet,
  createFileRoute,
  useRouterState,
} from '@tanstack/react-router';
import { SidebarInset, SidebarProvider } from '@ploutizo/ui/components/sidebar';
import { cn } from '@ploutizo/ui/lib/utils';
import { enforceAccessPolicy } from '@/lib/access/enforce-access-policy';
import { readCookie, writeCookie } from '@/lib/cookies/persistent-cookie';
import { CommandPaletteProvider } from '@/lib/command';
import { foldsSidebar } from '@/lib/layout/folds-sidebar';
import { resolveMainContentLayout } from '@/lib/layout/main-content-layout';
import {
  calendarDateIn,
  visitorTimeZone,
} from '@/lib/time-zone/visitor-time-zone';
import { AppSidebar } from '../components/AppSidebar';
import { ErrorBoundary } from '../components/error-boundary/ErrorBoundary';
import { TopBar } from '../components/TopBar';
import { useThemeKeyboardShortcut } from '../hooks/useThemeKeyboardShortcut';

const LayoutShell = () => {
  useThemeKeyboardShortcut();
  // A page that folds the sidebar keeps its own state, so leaving it brings
  // back how the person had it.
  const defaultOpen = Route.useLoaderData();
  const [sidebarOpen, setSidebarOpen] = useState(defaultOpen);
  const rememberSidebarOpen = (open: boolean) => {
    setSidebarOpen(open);
    writeCookie('sidebar_state', String(open));
  };
  const [foldedPageSidebarOpen, setFoldedPageSidebarOpen] = useState(false);
  const isFolded = useRouterState({
    select: (state) => foldsSidebar(state.matches),
  });
  const mainContentLayout = useRouterState({
    select: (state) => resolveMainContentLayout(state.matches),
  });

  return (
    <CommandPaletteProvider>
      <div
        data-app-shell
        className="flex h-dvh flex-col overflow-hidden bg-sidebar"
      >
        <SidebarProvider
          open={isFolded ? foldedPageSidebarOpen : sidebarOpen}
          onOpenChange={
            isFolded ? setFoldedPageSidebarOpen : rememberSidebarOpen
          }
          className="min-h-0 flex-1 flex-col"
        >
          <TopBar />
          <div className="flex min-h-0 flex-1">
            <AppSidebar />
            <SidebarInset className="min-w-0">
              <main
                className={cn(
                  'flex min-h-0 flex-1 flex-col p-6',
                  mainContentLayout === 'scroll' && 'overflow-auto',
                  mainContentLayout === 'viewport' && 'overflow-hidden'
                )}
              >
                {/* On the server, a page that throws leaves out only the page. */}
                <Suspense fallback={null}>
                  <Outlet />
                </Suspense>
              </main>
            </SidebarInset>
          </div>
        </SidebarProvider>
      </div>
    </CommandPaletteProvider>
  );
};

export const Route = createFileRoute('/_layout')({
  beforeLoad: async ({ context, location }) => {
    await enforceAccessPolicy(context, 'active-household', location);
    // Worked out here so hydration uses the zone and day the server drew with.
    const timeZone = visitorTimeZone();
    return { timeZone, today: calendarDateIn(timeZone) };
  },
  loader: () => readCookie('sidebar_state') !== 'false',
  component: LayoutShell,
  // This route is the frame, so its own failure takes the whole screen.
  errorComponent: ErrorBoundary,
});
