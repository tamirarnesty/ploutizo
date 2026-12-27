import { Button } from '@ploutizo/ui/components/button';
import { DialogFooter } from '@ploutizo/ui/components/dialog';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { Text } from '@ploutizo/ui/components/text';
import { dollarsToCents, formatCurrency } from '@ploutizo/utils/currency';

export type SettleDialogFormFooterProps = {
  onClose: () => void;
  hasFailed: boolean;
  isSubmitting: boolean;
  amountDollars: number;
};

export const SettleDialogFormFooter = ({
  onClose,
  hasFailed,
  isSubmitting,
  amountDollars,
}: SettleDialogFormFooterProps) => {
  const isAmountInvalid = !Number.isFinite(amountDollars) || amountDollars <= 0;
  const amountCents = isAmountInvalid ? 0 : dollarsToCents(amountDollars);
  const settleLabel = isAmountInvalid
    ? 'Settle'
    : `Settle ${formatCurrency(amountCents)}`;

  return (
    <DialogFooter className="mt-6 sm:justify-between">
      <div aria-live="polite" className="min-w-0 flex-1">
        {hasFailed ? (
          <Text variant="error">
            Couldn't record the settlement. Try again.
          </Text>
        ) : null}
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" type="button" onClick={onClose}>
          Discard
        </Button>
        <LoadingButton
          type="submit"
          className="tabular-nums"
          loading={isSubmitting}
          loadingText="Settling…"
          disabled={isAmountInvalid}
        >
          {settleLabel}
        </LoadingButton>
      </div>
    </DialogFooter>
  );
};
