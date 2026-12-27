import { useRouter } from '@tanstack/react-router';
import { AreaError } from './AreaError';

/** Stands in for a page inside the frame. Pages without the frame use `ErrorBoundary`. */
export const PageError = () => {
  const router = useRouter();

  return (
    <AreaError
      label="this page"
      className="min-h-[60dvh]"
      // Loads the page again too; the boundary's own reset only redraws it.
      onRetry={() => void router.invalidate()}
    />
  );
};
