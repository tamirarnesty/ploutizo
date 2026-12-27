import { useLayoutEffect, useRef, useState } from 'react';
import { RotateCwIcon } from 'lucide-react';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { Text } from '@ploutizo/ui/components/text';
import { cn } from '@ploutizo/ui/lib/utils';
import type { FailedListStatus } from '@/lib/data-access/listStatus';
import { useRetryInPlace } from './useRetryInPlace';
import type { ControlRef } from './useRetryInPlace';

/** How many messages are on screen for each list. */
const messageCounts = new Map<string, number>();

/** A list can fail in several places at once, so only its first message is read out. */
const useIsFirstMessage = (label: string): boolean => {
  const [isFirst, setIsFirst] = useState(false);

  useLayoutEffect(() => {
    const count = messageCounts.get(label) ?? 0;
    messageCounts.set(label, count + 1);
    setIsFirst(count === 0);
    return () => {
      messageCounts.set(label, (messageCounts.get(label) ?? 1) - 1);
    };
  }, [label]);

  return isFirst;
};

/** The words of a failed list, read out once by screen readers. */
export const ListLoadErrorText = ({ label }: { label: string }) => {
  const isFirst = useIsFirstMessage(label);

  return (
    <Text as="span" variant="error" role={isFirst ? 'alert' : undefined}>
      Couldn't load {label}
    </Text>
  );
};

interface ListLoadErrorProps {
  /** The list as it reads mid-sentence, such as "categories". */
  label: string;
  status: FailedListStatus;
  onRetry: () => void;
  /** What takes the message's place once the list loads. */
  controlRef: ControlRef;
  className?: string;
}

/** Stands in for a control whose options failed to load, at the control's height. */
export const ListLoadError = ({
  label,
  status,
  onRetry,
  controlRef,
  className,
}: ListLoadErrorProps) => {
  const { messageRef, retry } = useRetryInPlace<HTMLDivElement>({
    onRetry,
    controlRef,
  });

  return (
    <div
      ref={messageRef}
      className={cn('flex h-8 items-center gap-1', className)}
    >
      <ListLoadErrorText label={label} />
      <LoadingButton
        type="button"
        variant="ghost"
        size="xs"
        aria-label={`Try again to load ${label}`}
        // The spinner takes the icon's place at its size, so nothing moves.
        className="[&_svg]:size-3"
        icon={<RotateCwIcon aria-hidden="true" />}
        loading={status === 'retrying'}
        focusableWhenDisabled
        onClick={retry}
      >
        Try again
      </LoadingButton>
    </div>
  );
};
