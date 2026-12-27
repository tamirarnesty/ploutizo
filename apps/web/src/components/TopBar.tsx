import {
  OrganizationSwitcher,
  UserButton,
  useAuth,
} from '@clerk/tanstack-react-start';
import { ClientOnly } from '@tanstack/react-router';
import { SidebarTrigger } from '@ploutizo/ui/components/sidebar';
import { Separator } from '@ploutizo/ui/components/separator';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { AppLogo } from './AppLogo';

const userButtonFallback = <Skeleton className="size-7 rounded-full" />;

export const TopBar = () => {
  const { isLoaded, isSignedIn } = useAuth();
  const showClerkChrome = isLoaded && isSignedIn;

  return (
    <header className="z-20 flex min-h-12 shrink-0 items-center gap-2 bg-sidebar px-3 pt-2 md:gap-3 md:px-4">
      {/* Mobile-only sidebar trigger — left of logo. 44px tall for a thumb. */}
      <SidebarTrigger className="size-11 md:hidden" />
      <AppLogo />
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {/* Clerk can load mid-hydration, and its components would then differ from the server's. */}
        {showClerkChrome ? (
          <>
            <ClientOnly>
              <OrganizationSwitcher
                hidePersonal={true}
                afterCreateOrganizationUrl="/dashboard"
                afterSelectOrganizationUrl="/dashboard"
                appearance={{
                  elements: {
                    rootBox: 'min-w-0',
                    organizationSwitcherTrigger:
                      'max-w-[9rem] px-2 sm:max-w-none',
                  },
                }}
              />
            </ClientOnly>
            <Separator orientation="vertical" className="hidden sm:flex" />
            <ClientOnly fallback={userButtonFallback}>
              <UserButton fallback={userButtonFallback} />
            </ClientOnly>
          </>
        ) : null}
      </div>
    </header>
  );
};
