import { SignIn } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import { ClerkCardFallback } from '@/components/ClerkCardFallback';
import { sanitizeReturnPath } from '@/lib/access';
import { enforceAccessPolicy } from '@/lib/access/enforce-access-policy';
import { PWA_APP_NAME } from '@/pwa/pwa-brand';

const Page = () => {
  const { redirect: returnPath } = Route.useSearch();
  // Later steps such as factor-one have their own headings and sizes.
  const { _splat: step } = Route.useParams();
  const fallback = step ? null : (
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
        {...(returnPath ? { forceRedirectUrl: returnPath } : {})}
      />
    </div>
  );
};

export const Route = createFileRoute('/sign-in/$')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const redirect = sanitizeReturnPath(search.redirect);
    return redirect ? { redirect } : {};
  },
  beforeLoad: async ({ context, location }) => {
    await enforceAccessPolicy(context, 'guest', location.href);
  },
  component: Page,
});
