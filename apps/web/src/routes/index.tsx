import { createFileRoute } from '@tanstack/react-router';
import { enforceAccessPolicy } from '@/lib/access/enforce-access-policy';
import { ErrorBoundary } from '@/components/error-boundary/ErrorBoundary';
import { HomePage } from '@/components/home/HomePage';

export const Route = createFileRoute('/')({
  beforeLoad: async ({ context, location }) => {
    await enforceAccessPolicy(context, 'guest', location);
  },
  component: HomePage,
  errorComponent: ErrorBoundary,
});
