import { useAuth } from '@clerk/tanstack-react-start';
import { SidebarTrigger } from '@ploutizo/ui/components/sidebar';
import { Separator } from '@ploutizo/ui/components/separator';
import { AppLogo } from './AppLogo';
import { AccountMenu } from './top-bar/AccountMenu';
import { HouseholdMenu } from './top-bar/HouseholdMenu';

export const TopBar = () => {
  const { orgId, sessionClaims } = useAuth();

  return (
    <header className="z-20 flex min-h-12 shrink-0 items-center gap-2 bg-sidebar px-3 pt-2 md:gap-3 md:px-4">
      {/* Mobile-only sidebar trigger — left of logo. 44px tall for a thumb. */}
      <SidebarTrigger className="size-11 md:hidden" />
      <AppLogo />
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {orgId ? (
          <>
            <HouseholdMenu
              household={{
                id: orgId,
                name: sessionClaims.householdName,
                imageUrl: sessionClaims.householdImageUrl,
              }}
            />
            <Separator orientation="vertical" className="hidden sm:flex" />
            <AccountMenu
              name={sessionClaims.memberName}
              imageUrl={sessionClaims.memberImageUrl}
            />
          </>
        ) : null}
      </div>
    </header>
  );
};
