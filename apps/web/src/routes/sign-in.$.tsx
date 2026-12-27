import { SignIn } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import { ClerkCardFallback } from '@/components/ClerkCardFallback';
import { ErrorBoundary } from '@/components/error-boundary/ErrorBoundary';
import { enforceAccessPolicy } from '@/lib/access/enforce-access-policy';
import { PWA_APP_NAME } from '@/pwa/pwa-brand';

const Page = () => {
  const fallback = (
    <ClerkCardFallback
      title={`Sign in to ${PWA_APP_NAME}`}
      subtitle="Welcome back! Please sign in to continue"
      height="h-[359px] min-[481px]:h-[319px]"
    />
  );
  return (
    <div className="flex min-h-screen items-center justify-center">
      <SignIn
        // The SDK passes `fallback` on to Clerk but leaves it out of its types.
        {...{ fallback }}
        fallbackRedirectUrl="/dashboard"
      />
    </div>
  );
};

export const Route = createFileRoute('/sign-in/$')({
  beforeLoad: async ({ context, location }) => {
    await enforceAccessPolicy(context, 'guest', location);
  },
  component: Page,
  errorComponent: ErrorBoundary,
});
