import { useEffect } from 'react';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { useGetHouseholdSettings } from '@/lib/data-access/household';
import { showFailureToast } from '@/lib/showFailureToast';

/**
 * Review reads the settings only to auto-check rows, so nothing on the page
 * shows that they are missing.
 */
const TOAST_ID = 'import-review-household-settings-failed';

export const useHouseholdSettingsFailureToast = () => {
  const { isLoadingError, refetch } = useGetHouseholdSettings();

  useEffect(() => {
    if (!isLoadingError) return;
    showFailureToast(
      "Couldn't load household settings. Rows that become ready won't be checked automatically.",
      {
        id: TOAST_ID,
        onRetry: () => {
          void refetch();
        },
      }
    );
    return () => {
      toast.dismiss(TOAST_ID);
    };
  }, [isLoadingError, refetch]);
};
