import { SignUp } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import { ClerkCardFallback } from '@/components/ClerkCardFallback';
import { ErrorBoundary } from '@/components/error-boundary/ErrorBoundary';
import { enforceAccessPolicy } from '@/lib/access/enforce-access-policy';

const Page = () => {
  const fallback = (
    <ClerkCardFallback
      title="Create your account"
      subtitle="Welcome! Please fill in the details to get started."
      height="h-[679px] min-[481px]:h-[565px]"
    />
  );
  return (
    <div className="flex min-h-screen items-center justify-center">
      <SignUp
        // The SDK passes `fallback` on to Clerk but leaves it out of its types.
        {...{ fallback }}
        fallbackRedirectUrl="/dashboard"
      />
    </div>
  );
};

export const Route = createFileRoute('/sign-up/$')({
  beforeLoad: async ({ context, location }) => {
    await enforceAccessPolicy(context, 'guest', location);
  },
  component: Page,
  errorComponent: ErrorBoundary,
});
