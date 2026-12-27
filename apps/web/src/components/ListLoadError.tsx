import { Button } from '@ploutizo/ui/components/button';
import { Text } from '@ploutizo/ui/components/text';
import { cn } from '@ploutizo/ui/lib/utils';

interface ListLoadErrorProps {
  /** The list as it reads mid-sentence, such as "categories". */
  label: string;
  onRetry: () => void;
  className?: string;
}

/** Stands in for a control whose options failed to load, at the control's height. */
export const ListLoadError = ({
  label,
  onRetry,
  className,
}: ListLoadErrorProps) => (
  <div className={cn('flex h-8 items-center gap-1', className)}>
    <Text variant="error">Couldn't load {label}</Text>
    <Button
      type="button"
      variant="ghost"
      size="xs"
      aria-label={`Retry loading ${label}`}
      onClick={onRetry}
    >
      Retry
    </Button>
  </div>
);
