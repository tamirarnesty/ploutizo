import { toast } from '@ploutizo/ui/components/sonner-api';

interface FailureToastOptions {
  /** A repeat with the same id reuses the toast. Defaults to the message. */
  id?: string;
  /** Adds a "Try again" button, for when the control that failed is gone. */
  onRetry?: () => void;
  /** A second line under the message. */
  description?: string;
}

/**
 * Says that a change didn't save, when nothing on the page can. It stays until
 * dismissed, and the button stays in place while it tries.
 */
export const showFailureToast = (
  message: string,
  { id = message, onRetry, description }: FailureToastOptions = {}
) => {
  toast.error(message, {
    id,
    ...(description ? { description } : {}),
    duration: Infinity,
    closeButton: true,
    action: onRetry && {
      label: 'Try again',
      onClick: (event) => {
        event.preventDefault();
        onRetry();
      },
    },
  });
};
