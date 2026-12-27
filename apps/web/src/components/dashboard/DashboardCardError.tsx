import { Button } from '@ploutizo/ui/components/button';
import { Text } from '@ploutizo/ui/components/text';
import { useDashboardRefresh } from './DashboardRefreshContext';

/** A failed card's message. Its Refresh is the header's, so it reloads the whole page's data. */
export const DashboardCardError = ({ label }: { label: string }) => {
  const { onRefresh, isRefreshing } = useDashboardRefresh();

  return (
    <Text variant="caption" role="alert">
      Couldn't load {label}.{' '}
      <Button
        type="button"
        variant="link"
        // Sits in the sentence, with a larger area to tap. The link colour is too dim on a dark card.
        className="relative h-auto p-0 align-baseline text-xs text-foreground underline after:absolute after:-inset-x-2 after:-inset-y-3 aria-disabled:opacity-50"
        // Keeps focus while disabled, in case the refresh fails too.
        focusableWhenDisabled
        disabled={isRefreshing}
        onClick={onRefresh}
      >
        Refresh
      </Button>{' '}
      to try again.
    </Text>
  );
};
