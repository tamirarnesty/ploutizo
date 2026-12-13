import { useEffect } from 'react';

interface ImportReviewLeaveGuardOptions {
  hasUnsavedWork: boolean;
  flush: () => Promise<boolean>;
}

/**
 * Pending edits are durable across navigation and tab close, so leaving
 * review never blocks. Hiding the tab expedites the drain best effort.
 * Commit points (Continue, Finalize) gate on flush separately.
 */
export const useImportReviewLeaveGuard = ({
  hasUnsavedWork,
  flush,
}: ImportReviewLeaveGuardOptions) => {
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && hasUnsavedWork) {
        void flush();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flush, hasUnsavedWork]);
};
