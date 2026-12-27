import { createFileRoute } from '@tanstack/react-router';
import { enforceAccessPolicy } from '@/lib/access/enforce-access-policy';
import { ErrorBoundary } from '../components/error-boundary/ErrorBoundary';
import { Onboarding } from '../components/onboarding/Onboarding';

export const Route = createFileRoute('/onboarding')({
  beforeLoad: async ({ context, location }) => {
    await enforceAccessPolicy(context, 'signed-in', location);
  },
  component: Onboarding,
  errorComponent: ErrorBoundary,
});
