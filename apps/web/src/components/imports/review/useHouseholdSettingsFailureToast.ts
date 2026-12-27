import { useEffect } from 'react';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { useGetHouseholdSettings } from '@/lib/data-access/household';

/**
 * Review reads the settings only to auto-check rows, so nothing on the page
 * shows that they are missing.
 */
export const useHouseholdSettingsFailureToast = () => {
  const { isLoadingError, refetch } = useGetHouseholdSettings();

  useEffect(() => {
    if (!isLoadingError) return;
    // A new toast each time: one reused while it closes would not come back.
    const toastId = toast.error(
      "Couldn't load household settings. Rows that become ready won't be checked automatically.",
      {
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
      toast.dismiss(toastId);
    };
  }, [isLoadingError, refetch]);
};
