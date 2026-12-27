import { useEffect } from 'react';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { useGetHouseholdSettings } from '@/lib/data-access/household';

export const HOUSEHOLD_SETTINGS_FAILED_TOAST_ID =
  'import-review-household-settings-failed';

/**
 * Review reads the settings only to auto-check rows, so nothing on the page
 * shows that they are missing.
 */
export const useHouseholdSettingsFailureToast = () => {
  const { isLoadingError, refetch } = useGetHouseholdSettings();

  useEffect(() => {
    if (!isLoadingError) return;
    toast.error(
      "Couldn't load household settings. Rows that become ready won't be checked automatically.",
      {
        id: HOUSEHOLD_SETTINGS_FAILED_TOAST_ID,
        duration: Infinity,
        action: {
          label: 'Retry',
          onClick: () => {
            void refetch();
          },
        },
      }
    );
    return () => {
      toast.dismiss(HOUSEHOLD_SETTINGS_FAILED_TOAST_ID);
    };
  }, [isLoadingError, refetch]);
};
