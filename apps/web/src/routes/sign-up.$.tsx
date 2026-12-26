import { SignUp } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import { ClerkCardFallback } from '@/components/ClerkCardFallback';
import { enforceAccessPolicy } from '@/lib/access/enforce-access-policy';

const Page = () => {
  // Later steps such as verify-email-address have their own headings and sizes.
  const { _splat: step } = Route.useParams();
  const fallback = step ? null : (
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
    await enforceAccessPolicy(context, 'guest', location.href);
  },
  component: Page,
});
