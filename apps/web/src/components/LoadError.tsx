import { RotateCcw } from 'lucide-react';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { Text } from '@ploutizo/ui/components/text';

interface LoadErrorProps {
  /** The area as it reads mid-sentence, such as "transactions". */
  label: string;
  /** Loads the area again. Without it there is no button. */
  onRetry?: () => void;
  isRetrying?: boolean;
}

/** Keep it mounted while a retry runs, with `hasLoadFailed`, so the button keeps focus. */
export const LoadError = ({ label, onRetry, isRetrying }: LoadErrorProps) => (
  <div className="flex flex-col items-start gap-2">
    {/* The button stays outside the alert, so its spinner isn't announced as part of it. */}
    <Text variant="error" role="alert">
      Couldn't load {label}. Check your connection and try again.
    </Text>
    {onRetry ? (
      <LoadingButton
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Try again to load ${label}`}
        // The spinner's size, so the label stays put when it takes over.
        icon={<RotateCcw className="size-4" />}
        loading={isRetrying}
        // A natively disabled button would drop keyboard focus.
        focusableWhenDisabled
        onClick={onRetry}
      >
        Try again
      </LoadingButton>
    ) : null}
  </div>
);
