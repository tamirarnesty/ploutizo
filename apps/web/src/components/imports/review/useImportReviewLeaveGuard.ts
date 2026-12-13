import { useEffect } from 'react';

interface ImportReviewLeaveGuardOptions {
  hasUnsavedWork: boolean;
  /** False when pending edits live only in memory and a reload would lose them. */
  durable: boolean;
  flush: () => Promise<boolean>;
}

/**
 * Pending edits are durable across navigation and tab close when the store
 * is IndexedDB-backed, so leaving review never blocks. With an in-memory
 * store a close would lose edits, so the browser warning stays. Hiding the
 * tab expedites the drain best effort either way. Commit points (Continue,
 * Finalize) gate on flush separately.
 */
export const useImportReviewLeaveGuard = ({
  hasUnsavedWork,
  durable,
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

  useEffect(() => {
    if (durable || !hasUnsavedWork) return;
    const warnOnClose = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warnOnClose);
    return () => {
      window.removeEventListener('beforeunload', warnOnClose);
    };
  }, [durable, hasUnsavedWork]);
};
