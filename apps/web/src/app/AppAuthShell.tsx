import { ClerkProvider } from '@clerk/tanstack-react-start';
import { shadcn } from '@clerk/ui/themes';
import { SessionGuard } from '@/lib/access/SessionGuard';
import { OfflineReturnNavigation } from '@/pwa/OfflineReturnNavigation';
import type { ReactNode } from 'react';

export const AppAuthShell = ({ children }: { children: ReactNode }) => {
  return (
    <ClerkProvider appearance={{ theme: shadcn }} afterSignOutUrl="/sign-in/$">
      <SessionGuard>
        <OfflineReturnNavigation />
        {children}
      </SessionGuard>
    </ClerkProvider>
  );
};
